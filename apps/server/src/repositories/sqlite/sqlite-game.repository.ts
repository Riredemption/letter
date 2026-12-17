import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { deserializeScript, serializeScript } from '../../domain/script.ts';
import type {
  CreateGameInput,
  FinishGameInput,
  GameMessageRecord,
  GameRecord,
  GameRepository,
} from '../game.repository.ts';

const COLUMNS =
  'id, user_id, theme, style, title, status, script_json, ask_count, created_at, updated_at, finished_at, expires_at, accusation_json, review_json';

interface GameRow {
  id: string;
  user_id: string;
  theme: string;
  style: string;
  title: string;
  status: 'active' | 'finished';
  script_json: string;
  ask_count: number;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  expires_at: string;
  accusation_json: string | null;
  review_json: string | null;
}

interface MessageRow {
  id: string;
  game_id: string;
  role: 'user' | 'assistant';
  content: string;
  act_id: number;
  created_at: string;
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function mapGame(row: GameRow): GameRecord {
  return {
    id: row.id,
    userId: row.user_id,
    theme: row.theme,
    style: row.style,
    title: row.title,
    status: row.status,
    script: deserializeScript(row.script_json),
    askCount: Number(row.ask_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
    expiresAt: row.expires_at,
    accusation: parseJson(row.accusation_json),
    review: parseJson(row.review_json),
  };
}

function mapMessage(row: MessageRow): GameMessageRecord {
  return {
    id: row.id,
    gameId: row.game_id,
    role: row.role,
    content: row.content,
    actId: Number(row.act_id),
    createdAt: row.created_at,
  };
}

export class SqliteGameRepository implements GameRepository {
  private readonly insertStmt: StatementSync;
  private readonly findByIdStmt: StatementSync;
  private readonly listStmt: StatementSync;
  private readonly countStmt: StatementSync;
  private readonly incrementAskStmt: StatementSync;
  private readonly finishStmt: StatementSync;
  private readonly insertMessageStmt: StatementSync;
  private readonly listMessagesStmt: StatementSync;
  private readonly deleteExpiredStmt: StatementSync;
  private readonly deleteByUserStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.insertStmt = db.prepare(
      `INSERT INTO games (id, user_id, theme, style, title, status, script_json, ask_count, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, 0, ?, ?, ?)
       RETURNING ${COLUMNS}`,
    );
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM games WHERE id = ?`);
    this.listStmt = db.prepare(
      `SELECT ${COLUMNS} FROM games
       WHERE user_id = ? AND expires_at > ?
       ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    );
    this.countStmt = db.prepare('SELECT COUNT(*) AS total FROM games WHERE user_id = ? AND expires_at > ?');
    this.incrementAskStmt = db.prepare(
      'UPDATE games SET ask_count = ask_count + 1, updated_at = ? WHERE id = ? RETURNING ask_count',
    );
    this.finishStmt = db.prepare(
      `UPDATE games SET status = 'finished', accusation_json = ?, review_json = ?,
         finished_at = ?, updated_at = ?
       WHERE id = ? RETURNING ${COLUMNS}`,
    );
    this.insertMessageStmt = db.prepare(
      `INSERT INTO game_messages (id, game_id, role, content, act_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    this.listMessagesStmt = db.prepare(
      `SELECT id, game_id, role, content, act_id, created_at FROM game_messages
       WHERE game_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    );
    this.deleteExpiredStmt = db.prepare('DELETE FROM games WHERE expires_at <= ?');
    this.deleteByUserStmt = db.prepare('DELETE FROM games WHERE user_id = ?');
  }

  async create(input: CreateGameInput): Promise<GameRecord> {
    const row = this.insertStmt.get(
      input.id,
      input.userId,
      input.theme,
      input.style,
      input.title,
      serializeScript(input.script),
      input.createdAt,
      input.createdAt,
      input.expiresAt,
    ) as unknown as GameRow | undefined;
    if (!row) throw new Error('对局创建失败：未返回记录');
    return mapGame(row);
  }

  async findById(id: string): Promise<GameRecord | null> {
    const row = this.findByIdStmt.get(id) as unknown as GameRow | undefined;
    return row ? mapGame(row) : null;
  }

  async listByUserId(userId: string, limit: number, offset: number, nowIso: string): Promise<GameRecord[]> {
    const rows = this.listStmt.all(userId, nowIso, limit, offset) as unknown as GameRow[];
    return rows.map(mapGame);
  }

  async countByUserId(userId: string, nowIso: string): Promise<number> {
    const row = this.countStmt.get(userId, nowIso) as unknown as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  async incrementAskCount(gameId: string, at: string): Promise<number> {
    const row = this.incrementAskStmt.get(at, gameId) as unknown as { ask_count: number } | undefined;
    return Number(row?.ask_count ?? 0);
  }

  async finish(input: FinishGameInput): Promise<GameRecord> {
    const row = this.finishStmt.get(
      JSON.stringify(input.accusation),
      JSON.stringify(input.review),
      input.finishedAt,
      input.finishedAt,
      input.gameId,
    ) as unknown as GameRow | undefined;
    if (!row) throw new Error('对局不存在');
    return mapGame(row);
  }

  async appendMessage(message: GameMessageRecord): Promise<void> {
    this.insertMessageStmt.run(
      message.id,
      message.gameId,
      message.role,
      message.content,
      message.actId,
      message.createdAt,
    );
  }

  async listMessages(gameId: string, limit: number): Promise<GameMessageRecord[]> {
    const rows = this.listMessagesStmt.all(gameId, limit) as unknown as MessageRow[];
    return rows.map(mapMessage).reverse();
  }

  async deleteExpired(beforeIso: string): Promise<number> {
    const result = this.deleteExpiredStmt.run(beforeIso);
    return Number(result.changes);
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.deleteByUserStmt.run(userId);
  }
}

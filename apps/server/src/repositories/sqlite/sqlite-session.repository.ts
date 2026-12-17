import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { CreateSessionInput, SessionRecord, SessionRepository } from '../session.repository.ts';

const COLUMNS = 'id, user_id, token_hash, created_at, last_used_at, expires_at, revoked_at';

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  revoked_at: string | null;
}

function mapRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

export class SqliteSessionRepository implements SessionRepository {
  private readonly insertStmt: StatementSync;
  private readonly findByHashStmt: StatementSync;
  private readonly touchStmt: StatementSync;
  private readonly revokeStmt: StatementSync;
  private readonly deleteByUserStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.insertStmt = db.prepare(
      `INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    );
    this.findByHashStmt = db.prepare(`SELECT ${COLUMNS} FROM sessions WHERE token_hash = ?`);
    this.touchStmt = db.prepare('UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?');
    this.revokeStmt = db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL');
    this.deleteByUserStmt = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  }

  async create(input: CreateSessionInput): Promise<void> {
    this.insertStmt.run(
      input.id,
      input.userId,
      input.tokenHash,
      input.createdAt,
      input.lastUsedAt,
      input.expiresAt,
    );
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const row = this.findByHashStmt.get(tokenHash) as unknown as SessionRow | undefined;
    return row ? mapRow(row) : null;
  }

  async touch(id: string, lastUsedAt: string, expiresAt: string): Promise<void> {
    this.touchStmt.run(lastUsedAt, expiresAt, id);
  }

  async revoke(id: string, at: string): Promise<void> {
    this.revokeStmt.run(at, id);
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.deleteByUserStmt.run(userId);
  }
}

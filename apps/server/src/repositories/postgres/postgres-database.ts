import { createRequire } from 'node:module';
import type { AppConfig } from '../../config/index.ts';
import type { LoginPlatform } from '../../domain/session.ts';
import type { ProgressState } from '../../domain/progress.ts';
import { deserializeScript, serializeScript } from '../../domain/script.ts';
import type { UserRole, UserStatus } from '../../domain/user.ts';
import { AppError } from '../../errors/app-error.ts';
import type { GameMessageRecord, GameRecord, GameRepository } from '../game.repository.ts';
import type { ProgressOwner, ProgressRecord, ProgressRepository, SaveProgressInput } from '../progress.repository.ts';
import type { QuotaRepository, QuotaUsageRecord } from '../quota.repository.ts';
import type {
  CreateSessionInput,
  RotateSessionInput,
  SessionRecord,
  SessionRepository,
} from '../session.repository.ts';
import { DuplicateOpenIdError, type CreateUserInput, type UserRecord, type UserRepository } from '../user.repository.ts';

/** pg 的最小类型声明：本仓库不安装 pg，缺失时由 createPostgresRepositories 给出明确提示 */
interface PgQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}
interface PgClient {
  query(text: string, values?: unknown[]): Promise<PgQueryResult>;
  release(): void;
}
interface PgPool extends PgClient {
  connect(): Promise<PgClient>;
  end(): Promise<void>;
}
interface PgModule {
  Pool: new (options: { connectionString: string; max?: number }) => PgPool;
}

/**
 * Postgres 表结构，与 SQLite 版本字段一一对应。
 * 迁移方式：首次启动自动建表；生产建议把这段 DDL 交给 migrations 工具管理。
 */
const DDL_POSTGRES = `
CREATE TABLE IF NOT EXISTS users (
  id                      TEXT PRIMARY KEY,
  openid_hash             TEXT NOT NULL UNIQUE,
  openid_enc              TEXT NOT NULL,
  unionid_hash            TEXT UNIQUE,
  unionid_enc             TEXT,
  nickname                TEXT,
  avatar_url              TEXT,
  role                    TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_deletion', 'banned')),
  created_at              TEXT NOT NULL,
  last_login_at           TEXT,
  deletion_requested_at   TEXT,
  deletion_scheduled_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at);
CREATE INDEX IF NOT EXISTS idx_users_deletion ON users (status, deletion_scheduled_at);

CREATE TABLE IF NOT EXISTS sessions (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_hash          TEXT NOT NULL UNIQUE,
  refresh_hash         TEXT NOT NULL UNIQUE,
  previous_refresh_hash TEXT,
  family_id            TEXT NOT NULL,
  device_id            TEXT NOT NULL,
  device_name          TEXT,
  platform             TEXT NOT NULL CHECK (platform IN ('miniapp', 'h5')),
  created_at           TEXT NOT NULL,
  last_used_at         TEXT NOT NULL,
  access_expires_at    TEXT NOT NULL,
  refresh_expires_at   TEXT NOT NULL,
  rotated_at           TEXT,
  revoked_at           TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_sessions_family ON sessions (family_id);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_exp ON sessions (refresh_expires_at);

CREATE TABLE IF NOT EXISTS daily_quota (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, quota_date)
);
CREATE INDEX IF NOT EXISTS idx_daily_quota_date ON daily_quota (quota_date);

CREATE TABLE IF NOT EXISTS progress (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision   INTEGER NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_progress (
  device_id      TEXT PRIMARY KEY,
  revision       INTEGER NOT NULL DEFAULT 1,
  state_json     TEXT NOT NULL,
  merged_user_id TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_progress_updated ON device_progress (updated_at);
CREATE INDEX IF NOT EXISTS idx_device_progress_merged ON device_progress (merged_user_id);

CREATE TABLE IF NOT EXISTS games (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  theme             TEXT NOT NULL,
  style             TEXT NOT NULL,
  title             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  script_json       TEXT NOT NULL,
  ask_count         INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  finished_at       TEXT,
  expires_at        TEXT NOT NULL,
  accusation_json   TEXT,
  review_json       TEXT
);
CREATE INDEX IF NOT EXISTS idx_games_user_created ON games (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_expires ON games (expires_at);

CREATE TABLE IF NOT EXISTS game_messages (
  id         TEXT PRIMARY KEY,
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL,
  act_id     INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_messages_game ON game_messages (game_id, created_at);
`;

const USER_COLUMNS =
  'id, openid_hash, openid_enc, unionid_hash, unionid_enc, nickname, avatar_url, role, status, created_at, last_login_at, deletion_requested_at, deletion_scheduled_at';
const SESSION_COLUMNS =
  'id, user_id, access_hash, refresh_hash, previous_refresh_hash, family_id, device_id, device_name, platform, created_at, last_used_at, access_expires_at, refresh_expires_at, rotated_at, revoked_at';
const GAME_COLUMNS =
  'id, user_id, theme, style, title, status, script_json, ask_count, created_at, updated_at, finished_at, expires_at, accusation_json, review_json';

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function num(value: unknown): number {
  return Number(value);
}
function parseJson(raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(String(raw)) as unknown;
  } catch {
    return null;
  }
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: str(row.id),
    openIdHash: str(row.openid_hash),
    openIdEnc: str(row.openid_enc),
    unionIdHash: nullableStr(row.unionid_hash),
    unionIdEnc: nullableStr(row.unionid_enc),
    nickname: nullableStr(row.nickname),
    avatarUrl: nullableStr(row.avatar_url),
    role: str(row.role) as UserRole,
    status: str(row.status) as UserStatus,
    createdAt: str(row.created_at),
    lastLoginAt: nullableStr(row.last_login_at),
    deletionRequestedAt: nullableStr(row.deletion_requested_at),
    deletionScheduledAt: nullableStr(row.deletion_scheduled_at),
  };
}

function mapSession(row: Record<string, unknown>): SessionRecord {
  return {
    id: str(row.id),
    userId: str(row.user_id),
    accessHash: str(row.access_hash),
    refreshHash: str(row.refresh_hash),
    previousRefreshHash: nullableStr(row.previous_refresh_hash),
    familyId: str(row.family_id),
    deviceId: str(row.device_id),
    deviceName: nullableStr(row.device_name),
    platform: str(row.platform) as LoginPlatform,
    createdAt: str(row.created_at),
    lastUsedAt: str(row.last_used_at),
    accessExpiresAt: str(row.access_expires_at),
    refreshExpiresAt: str(row.refresh_expires_at),
    rotatedAt: nullableStr(row.rotated_at),
    revokedAt: nullableStr(row.revoked_at),
  };
}

function mapQuota(row: Record<string, unknown>): QuotaUsageRecord {
  return {
    userId: str(row.user_id),
    date: str(row.quota_date),
    used: num(row.used),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

function mapGame(row: Record<string, unknown>): GameRecord {
  return {
    id: str(row.id),
    userId: str(row.user_id),
    theme: str(row.theme),
    style: str(row.style),
    title: str(row.title),
    status: str(row.status) as GameRecord['status'],
    script: deserializeScript(str(row.script_json)),
    askCount: num(row.ask_count),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
    finishedAt: nullableStr(row.finished_at),
    expiresAt: str(row.expires_at),
    accusation: parseJson(row.accusation_json),
    review: parseJson(row.review_json),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /duplicate key value/i.test(error.message);
}

class PostgresUserRepository implements UserRepository {
  private readonly pool: PgPool;

  constructor(pool: PgPool) {
    this.pool = pool;
  }


  async findById(id: string): Promise<UserRecord | null> {
    const result = await this.pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async findByOpenIdHash(openIdHash: string): Promise<UserRecord | null> {
    const result = await this.pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE openid_hash = $1`, [openIdHash]);
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    try {
      const result = await this.pool.query(
        `INSERT INTO users (
           id, openid_hash, openid_enc, unionid_hash, unionid_enc, nickname, avatar_url,
           role, status, created_at, last_login_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9,$10)
         RETURNING ${USER_COLUMNS}`,
        [
          input.id,
          input.openIdHash,
          input.openIdEnc,
          input.unionIdHash,
          input.unionIdEnc,
          input.nickname,
          input.avatarUrl,
          input.role,
          input.createdAt,
          input.lastLoginAt,
        ],
      );
      const row = result.rows[0];
      if (!row) throw new Error('用户创建失败：未返回记录');
      return mapUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicateOpenIdError();
      throw error;
    }
  }

  async markLogin(id: string, at: string): Promise<void> {
    await this.pool.query('UPDATE users SET last_login_at = $1 WHERE id = $2', [at, id]);
  }

  async updateRole(id: string, role: UserRole): Promise<void> {
    await this.pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, id]);
  }

  async list(input: { limit: number; offset: number }): Promise<UserRecord[]> {
    const result = await this.pool.query(
      `SELECT ${USER_COLUMNS} FROM users ORDER BY created_at DESC, id LIMIT $1 OFFSET $2`,
      [input.limit, input.offset],
    );
    return result.rows.map(mapUser);
  }

  async count(): Promise<number> {
    const result = await this.pool.query('SELECT COUNT(*) AS total FROM users');
    return num(result.rows[0]?.total ?? 0);
  }

  async markPendingDeletion(id: string, requestedAt: string, scheduledAt: string): Promise<void> {
    await this.pool.query(
      `UPDATE users SET status = 'pending_deletion', deletion_requested_at = $1, deletion_scheduled_at = $2
       WHERE id = $3`,
      [requestedAt, scheduledAt, id],
    );
  }

  async restoreActive(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE users SET status = 'active', deletion_requested_at = NULL, deletion_scheduled_at = NULL
       WHERE id = $1 AND status = 'pending_deletion'`,
      [id],
    );
  }

  async findDueDeletions(nowIso: string, limit: number): Promise<UserRecord[]> {
    const result = await this.pool.query(
      `SELECT ${USER_COLUMNS} FROM users
       WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL AND deletion_scheduled_at <= $1
       ORDER BY deletion_scheduled_at LIMIT $2`,
      [nowIso, limit],
    );
    return result.rows.map(mapUser);
  }

  async deleteById(id: string): Promise<void> {
    await this.pool.query('DELETE FROM users WHERE id = $1', [id]);
  }
}

class PostgresSessionRepository implements SessionRepository {
  private readonly pool: PgPool;

  constructor(pool: PgPool) {
    this.pool = pool;
  }


  async createWithLimit(
    input: CreateSessionInput,
    maxActive: number,
  ): Promise<{ evictedSessionIds: string[] }> {
    const client = await this.pool.connect();
    const evictedSessionIds: string[] = [];
    try {
      await client.query('BEGIN');
      const active = await client.query(
        `SELECT id FROM sessions
         WHERE user_id = $1 AND revoked_at IS NULL AND refresh_expires_at > $2
         ORDER BY last_used_at ASC, id ASC
         FOR UPDATE`,
        [input.userId, input.createdAt],
      );
      const overflow = active.rows.length - maxActive + 1;
      for (let index = 0; index < overflow; index += 1) {
        const row = active.rows[index];
        if (!row) break;
        await client.query('UPDATE sessions SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL', [
          input.createdAt,
          str(row.id),
        ]);
        evictedSessionIds.push(str(row.id));
      }
      await client.query(
        `INSERT INTO sessions (
           id, user_id, access_hash, refresh_hash, previous_refresh_hash, family_id, device_id, device_name,
           platform, created_at, last_used_at, access_expires_at, refresh_expires_at, rotated_at, revoked_at
         ) VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9,$10,$11,$12,NULL,NULL)`,
        [
          input.id,
          input.userId,
          input.accessHash,
          input.refreshHash,
          input.familyId,
          input.deviceId,
          input.deviceName,
          input.platform,
          input.createdAt,
          input.lastUsedAt,
          input.accessExpiresAt,
          input.refreshExpiresAt,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return { evictedSessionIds };
  }

  async findByAccessHash(accessHash: string): Promise<SessionRecord | null> {
    const result = await this.pool.query(`SELECT ${SESSION_COLUMNS} FROM sessions WHERE access_hash = $1`, [
      accessHash,
    ]);
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }

  async findByRefreshHash(refreshHash: string): Promise<SessionRecord | null> {
    const result = await this.pool.query(`SELECT ${SESSION_COLUMNS} FROM sessions WHERE refresh_hash = $1 OR previous_refresh_hash = $1`, [
      refreshHash,
    ]);
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }

  async rotate(input: {
    currentRefreshHash: string;
    accessHash: string;
    refreshHash: string;
    accessExpiresAt: string;
    refreshExpiresAt: string;
    rotatedAt: string;
  }): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE sessions SET previous_refresh_hash = refresh_hash,
         access_hash = $1, refresh_hash = $2, access_expires_at = $3,
         refresh_expires_at = $4, rotated_at = $5, last_used_at = $6
       WHERE refresh_hash = $7 AND revoked_at IS NULL`,
      [
        input.accessHash,
        input.refreshHash,
        input.accessExpiresAt,
        input.refreshExpiresAt,
        input.rotatedAt,
        input.rotatedAt,
        input.currentRefreshHash,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async touch(id: string, lastUsedAt: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET last_used_at = $1 WHERE id = $2', [lastUsedAt, id]);
  }

  async revoke(id: string, at: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL', [at, id]);
  }

  async revokeAllByUserId(userId: string, at: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL', [
      at,
      userId,
    ]);
  }

  async revokeFamily(familyId: string, at: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = $1 WHERE family_id = $2 AND revoked_at IS NULL', [
      at,
      familyId,
    ]);
  }

  async listActiveByUserId(userId: string, nowIso: string): Promise<SessionRecord[]> {
    const result = await this.pool.query(
      `SELECT ${SESSION_COLUMNS} FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND refresh_expires_at > $2
       ORDER BY last_used_at DESC`,
      [userId, nowIso],
    );
    return result.rows.map(mapSession);
  }

  async deleteByUserId(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }
}

class PostgresQuotaRepository implements QuotaRepository {
  private readonly pool: PgPool;

  constructor(pool: PgPool) {
    this.pool = pool;
  }


  async get(userId: string, date: string): Promise<QuotaUsageRecord | null> {
    const result = await this.pool.query(
      'SELECT user_id, quota_date, used, created_at, updated_at FROM daily_quota WHERE user_id = $1 AND quota_date = $2',
      [userId, date],
    );
    return result.rows[0] ? mapQuota(result.rows[0]) : null;
  }

  async consume(input: { userId: string; date: string; limit: number; now: string }): Promise<QuotaUsageRecord | null> {
    const result = await this.pool.query(
      `INSERT INTO daily_quota (user_id, quota_date, used, created_at, updated_at)
       VALUES ($1, $2, 1, $3, $3)
       ON CONFLICT (user_id, quota_date) DO UPDATE SET
         used = daily_quota.used + 1,
         updated_at = EXCLUDED.updated_at
       WHERE daily_quota.used < $4
       RETURNING user_id, quota_date, used, created_at, updated_at`,
      [input.userId, input.date, input.now, input.limit],
    );
    return result.rows[0] ? mapQuota(result.rows[0]) : null;
  }

  async refund(userId: string, date: string, now: string): Promise<void> {
    await this.pool.query(
      'UPDATE daily_quota SET used = GREATEST(used - 1, 0), updated_at = $1 WHERE user_id = $2 AND quota_date = $3',
      [now, userId, date],
    );
  }

  async deleteByUserId(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM daily_quota WHERE user_id = $1', [userId]);
  }
}

class PostgresProgressRepository implements ProgressRepository {
  private readonly pool: PgPool;

  constructor(pool: PgPool) {
    this.pool = pool;
  }


  async get(owner: ProgressOwner): Promise<ProgressRecord | null> {
    const result =
      owner.kind === 'user'
        ? await this.pool.query(
            `SELECT user_id AS owner_id, revision, state_json, created_at, updated_at, NULL AS merged_user_id
             FROM progress WHERE user_id = $1`,
            [owner.id],
          )
        : await this.pool.query(
            `SELECT device_id AS owner_id, revision, state_json, created_at, updated_at, merged_user_id
             FROM device_progress WHERE device_id = $1`,
            [owner.id],
          );
    const row = result.rows[0];
    return row ? this.toRecord(owner.kind, owner.id, row) : null;
  }

  private toRecord(kind: 'user' | 'device', ownerId: string, row: Record<string, unknown>): ProgressRecord {
    return {
      ownerKind: kind,
      ownerId,
      revision: num(row.revision),
      state: parseJson(row.state_json) as ProgressState,
      createdAt: str(row.created_at),
      updatedAt: str(row.updated_at),
      mergedUserId: nullableStr(row.merged_user_id),
    };
  }

  async save(input: SaveProgressInput): Promise<ProgressRecord> {
    const now = new Date().toISOString();
    const stateJson = JSON.stringify(input.state);
    const table = input.owner.kind === 'user' ? 'progress' : 'device_progress';
    const keyColumn = input.owner.kind === 'user' ? 'user_id' : 'device_id';
    const mergedColumn = input.owner.kind === 'user' ? 'NULL' : 'merged_user_id';
    const ownerId = input.owner.id;

    if (input.baseRevision === undefined) {
      const result = await this.pool.query(
        `INSERT INTO ${table} (${keyColumn}, revision, state_json, created_at, updated_at)
         VALUES ($1, 1, $2, $3, $3)
         ON CONFLICT (${keyColumn}) DO UPDATE SET
           state_json = EXCLUDED.state_json,
           revision   = ${table}.revision + 1,
           updated_at = EXCLUDED.updated_at
         RETURNING ${keyColumn} AS owner_id, revision, state_json, created_at, updated_at, ${mergedColumn} AS merged_user_id`,
        [ownerId, stateJson, now],
      );
      const row = result.rows[0];
      if (!row) throw AppError.internal('进度写入失败：未返回记录');
      return this.toRecord(input.owner.kind, ownerId, row);
    }

    if (input.baseRevision === 0) {
      try {
        const result = await this.pool.query(
          `INSERT INTO ${table} (${keyColumn}, revision, state_json, created_at, updated_at)
           VALUES ($1, 1, $2, $3, $3)
           RETURNING ${keyColumn} AS owner_id, revision, state_json, created_at, updated_at, ${mergedColumn} AS merged_user_id`,
          [ownerId, stateJson, now],
        );
        const row = result.rows[0];
        if (!row) throw AppError.internal('进度创建失败：未返回记录');
        return this.toRecord(input.owner.kind, ownerId, row);
      } catch (error) {
        if (isUniqueViolation(error)) {
          const current = await this.get(input.owner);
          throw new AppError('PROGRESS_CONFLICT', '进度已存在，无法按 baseRevision=0 创建', {
            status: 409,
            code: 'PROGRESS_CONFLICT',
            details: { currentRevision: current?.revision ?? null },
          });
        }
        throw error;
      }
    }

    const result = await this.pool.query(
      `UPDATE ${table} SET state_json = $1, revision = revision + 1, updated_at = $2
       WHERE ${keyColumn} = $3 AND revision = $4
       RETURNING ${keyColumn} AS owner_id, revision, state_json, created_at, updated_at, ${mergedColumn} AS merged_user_id`,
      [stateJson, now, ownerId, input.baseRevision],
    );
    const row = result.rows[0];
    if (row) return this.toRecord(input.owner.kind, ownerId, row);

    const current = await this.get(input.owner);
    throw new AppError('PROGRESS_CONFLICT', '进度已被其它端更新，请先拉取最新进度', {
      status: 409,
      code: 'PROGRESS_CONFLICT',
      details: { currentRevision: current?.revision ?? null },
    });
  }

  async deleteByUserId(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM progress WHERE user_id = $1', [userId]);
    await this.pool.query('DELETE FROM device_progress WHERE merged_user_id = $1', [userId]);
  }

  async deleteByDeviceId(deviceId: string): Promise<void> {
    await this.pool.query('DELETE FROM device_progress WHERE device_id = $1', [deviceId]);
  }

  async markDeviceMerged(deviceId: string, userId: string, at: string): Promise<void> {
    await this.pool.query(
      'UPDATE device_progress SET merged_user_id = $1, updated_at = $2 WHERE device_id = $3',
      [userId, at, deviceId],
    );
  }

  async deleteDevicesUpdatedBefore(beforeIso: string): Promise<number> {
    const result = await this.pool.query('DELETE FROM device_progress WHERE updated_at < $1', [beforeIso]);
    return result.rowCount ?? 0;
  }
}

class PostgresGameRepository implements GameRepository {
  private readonly pool: PgPool;

  constructor(pool: PgPool) {
    this.pool = pool;
  }


  async create(input: {
    id: string;
    userId: string;
    theme: string;
    style: string;
    title: string;
    script: GameRecord['script'];
    createdAt: string;
    expiresAt: string;
  }): Promise<GameRecord> {
    const result = await this.pool.query(
      `INSERT INTO games (id, user_id, theme, style, title, status, script_json, ask_count, created_at, updated_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,'active',$6,0,$7,$7,$8)
       RETURNING ${GAME_COLUMNS}`,
      [
        input.id,
        input.userId,
        input.theme,
        input.style,
        input.title,
        serializeScript(input.script),
        input.createdAt,
        input.expiresAt,
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error('对局创建失败：未返回记录');
    return mapGame(row);
  }

  async findById(id: string): Promise<GameRecord | null> {
    const result = await this.pool.query(`SELECT ${GAME_COLUMNS} FROM games WHERE id = $1`, [id]);
    return result.rows[0] ? mapGame(result.rows[0]) : null;
  }

  async listByUserId(userId: string, limit: number, offset: number, nowIso: string): Promise<GameRecord[]> {
    const result = await this.pool.query(
      `SELECT ${GAME_COLUMNS} FROM games WHERE user_id = $1 AND expires_at > $2
       ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
      [userId, nowIso, limit, offset],
    );
    return result.rows.map(mapGame);
  }

  async countByUserId(userId: string, nowIso: string): Promise<number> {
    const result = await this.pool.query('SELECT COUNT(*) AS total FROM games WHERE user_id = $1 AND expires_at > $2', [
      userId,
      nowIso,
    ]);
    return num(result.rows[0]?.total ?? 0);
  }

  async incrementAskCount(gameId: string, at: string): Promise<number> {
    const result = await this.pool.query(
      'UPDATE games SET ask_count = ask_count + 1, updated_at = $1 WHERE id = $2 RETURNING ask_count',
      [at, gameId],
    );
    return num(result.rows[0]?.ask_count ?? 0);
  }

  async finish(input: { gameId: string; accusation: unknown; review: unknown; finishedAt: string }): Promise<GameRecord> {
    const result = await this.pool.query(
      `UPDATE games SET status = 'finished', accusation_json = $1, review_json = $2,
         finished_at = $3, updated_at = $3
       WHERE id = $4 RETURNING ${GAME_COLUMNS}`,
      [JSON.stringify(input.accusation), JSON.stringify(input.review), input.finishedAt, input.gameId],
    );
    const row = result.rows[0];
    if (!row) throw new Error('对局不存在');
    return mapGame(row);
  }

  async appendMessage(message: GameMessageRecord): Promise<void> {
    await this.pool.query(
      'INSERT INTO game_messages (id, game_id, role, content, act_id, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [message.id, message.gameId, message.role, message.content, message.actId, message.createdAt],
    );
  }

  async listMessages(gameId: string, limit: number): Promise<GameMessageRecord[]> {
    const result = await this.pool.query(
      `SELECT id, game_id, role, content, act_id, created_at FROM game_messages
       WHERE game_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
      [gameId, limit],
    );
    return result.rows
      .map((row) => ({
        id: str(row.id),
        gameId: str(row.game_id),
        role: str(row.role) as 'user' | 'assistant',
        content: str(row.content),
        actId: num(row.act_id),
        createdAt: str(row.created_at),
      }))
      .reverse();
  }

  async deleteExpired(beforeIso: string): Promise<number> {
    const result = await this.pool.query('DELETE FROM games WHERE expires_at <= $1', [beforeIso]);
    return result.rowCount ?? 0;
  }

  async deleteByUserId(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM games WHERE user_id = $1', [userId]);
  }
}

export interface PostgresStore {
  users: UserRepository;
  sessions: SessionRepository;
  quota: QuotaRepository;
  progress: ProgressRepository;
  games: GameRepository;
  close(): Promise<void>;
}

/**
 * 可选驱动：仅在 STORE_DRIVER=postgres 时加载。
 * pg 不在 dependencies 中，避免本地零依赖运行；生产环境请 `npm install pg`。
 */
export async function createPostgresStore(config: AppConfig): Promise<PostgresStore> {
  const connectionString = config.store.databaseUrl;
  if (!connectionString) throw new Error('STORE_DRIVER=postgres 时必须提供 DATABASE_URL');

  const require = createRequire(import.meta.url);
  let pg: PgModule;
  try {
    pg = require('pg') as PgModule;
  } catch {
    throw new Error('缺少 Postgres 驱动：请先执行 npm install pg（生产依赖），或改回 STORE_DRIVER=sqlite');
  }

  const pool = new pg.Pool({ connectionString, max: 10 });
  await pool.query(DDL_POSTGRES);

  return {
    users: new PostgresUserRepository(pool),
    sessions: new PostgresSessionRepository(pool),
    quota: new PostgresQuotaRepository(pool),
    progress: new PostgresProgressRepository(pool),
    games: new PostgresGameRepository(pool),
    close: async () => {
      await pool.end();
    },
  };
}

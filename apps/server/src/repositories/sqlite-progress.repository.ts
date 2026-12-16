import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { AppError } from '../errors/app-error.ts';
import type { ProgressState } from '../domain/progress.ts';
import type { ProgressRecord, ProgressRepository, SaveProgressInput } from './progress.repository.ts';

interface ProgressRow {
  device_id: string;
  revision: number;
  state_json: string;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'device_id, revision, state_json, created_at, updated_at';

function mapRow(row: ProgressRow): ProgressRecord {
  return {
    deviceId: row.device_id,
    revision: row.revision,
    state: JSON.parse(row.state_json) as ProgressState,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

/**
 * SQLite 实现（Node 22 内置 node:sqlite，零第三方依赖）。
 * 并发写入用 revision 条件更新做 CAS，跨进程同样安全。
 */
export class SqliteProgressRepository implements ProgressRepository {
  readonly driver = 'sqlite' as const;
  private readonly db: DatabaseSync;
  private readonly selectStmt: StatementSync;
  private readonly insertStmt: StatementSync;
  private readonly upsertStmt: StatementSync;
  private readonly casUpdateStmt: StatementSync;

  private constructor(db: DatabaseSync) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS progress (
        device_id  TEXT PRIMARY KEY,
        revision   INTEGER NOT NULL DEFAULT 1,
        state_json TEXT    NOT NULL,
        created_at TEXT    NOT NULL,
        updated_at TEXT    NOT NULL
      );
    `);

    this.selectStmt = this.db.prepare(`SELECT ${COLUMNS} FROM progress WHERE device_id = ?`);
    this.insertStmt = this.db.prepare(
      `INSERT INTO progress (device_id, revision, state_json, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?) RETURNING ${COLUMNS}`,
    );
    this.upsertStmt = this.db.prepare(
      `INSERT INTO progress (device_id, revision, state_json, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET
         state_json = excluded.state_json,
         revision   = progress.revision + 1,
         updated_at = excluded.updated_at
       RETURNING ${COLUMNS}`,
    );
    this.casUpdateStmt = this.db.prepare(
      `UPDATE progress SET
         state_json = ?,
         revision   = revision + 1,
         updated_at = ?
       WHERE device_id = ? AND revision = ?
       RETURNING ${COLUMNS}`,
    );
  }

  static async open(file: string): Promise<SqliteProgressRepository> {
    await mkdir(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA synchronous = NORMAL;');
    return new SqliteProgressRepository(db);
  }

  async get(deviceId: string): Promise<ProgressRecord | null> {
    const row = this.selectStmt.get(deviceId) as unknown as ProgressRow | undefined;
    return row ? mapRow(row) : null;
  }

  async save(input: SaveProgressInput): Promise<ProgressRecord> {
    const now = new Date().toISOString();
    const stateJson = JSON.stringify(input.state);
    const { deviceId, baseRevision } = input;

    if (baseRevision === undefined) {
      const row = this.upsertStmt.get(deviceId, stateJson, now, now) as unknown as ProgressRow | undefined;
      if (!row) throw AppError.internal('进度写入失败：未返回记录');
      return mapRow(row);
    }

    if (baseRevision === 0) {
      try {
        const row = this.insertStmt.get(deviceId, stateJson, now, now) as unknown as ProgressRow | undefined;
        if (!row) throw AppError.internal('进度创建失败：未返回记录');
        return mapRow(row);
      } catch (error) {
        if (isUniqueViolation(error)) {
          const current = await this.get(deviceId);
          throw new AppError('PROGRESS_CONFLICT', '进度已存在，无法按 baseRevision=0 创建', {
            status: 409,
            code: 'PROGRESS_CONFLICT',
            details: { currentRevision: current?.revision ?? null },
          });
        }
        throw error;
      }
    }

    const row = this.casUpdateStmt.get(stateJson, now, deviceId, baseRevision) as unknown as
      | ProgressRow
      | undefined;
    if (row) return mapRow(row);

    const current = await this.get(deviceId);
    throw new AppError('PROGRESS_CONFLICT', '进度已被其它端更新，请先拉取最新进度', {
      status: 409,
      code: 'PROGRESS_CONFLICT',
      details: { currentRevision: current?.revision ?? null },
    });
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

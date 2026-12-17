import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { ProgressState } from '../../domain/progress.ts';
import { AppError } from '../../errors/app-error.ts';
import type {
  ProgressOwner,
  ProgressRecord,
  ProgressRepository,
  SaveProgressInput,
} from '../progress.repository.ts';

interface ProgressRow {
  owner_id: string;
  revision: number;
  state_json: string;
  created_at: string;
  updated_at: string;
  merged_user_id: string | null;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

function conflict(message: string, currentRevision: number | null): AppError {
  return new AppError('PROGRESS_CONFLICT', message, {
    status: 409,
    code: 'PROGRESS_CONFLICT',
    details: { currentRevision },
  });
}

/**
 * 账号进度（progress）与匿名设备进度（device_progress）分表存储：
 * 账号进度主键 user_id，设备进度主键 device_id 并多一列 merged_user_id 标记合并归属。
 */
export class SqliteProgressRepository implements ProgressRepository {
  private readonly getUserStmt: StatementSync;
  private readonly getDeviceStmt: StatementSync;
  private readonly userInsertStmt: StatementSync;
  private readonly userUpsertStmt: StatementSync;
  private readonly userCasStmt: StatementSync;
  private readonly deviceInsertStmt: StatementSync;
  private readonly deviceUpsertStmt: StatementSync;
  private readonly deviceCasStmt: StatementSync;
  private readonly deleteByUserStmt: StatementSync;
  private readonly deleteMergedDevicesStmt: StatementSync;
  private readonly deleteByDeviceStmt: StatementSync;
  private readonly markMergedStmt: StatementSync;
  private readonly deleteOldDevicesStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.getUserStmt = db.prepare(
      `SELECT user_id AS owner_id, revision, state_json, created_at, updated_at, NULL AS merged_user_id
       FROM progress WHERE user_id = ?`,
    );
    this.getDeviceStmt = db.prepare(
      `SELECT device_id AS owner_id, revision, state_json, created_at, updated_at, merged_user_id
       FROM device_progress WHERE device_id = ?`,
    );
    this.userInsertStmt = db.prepare(
      `INSERT INTO progress (user_id, revision, state_json, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?)
       RETURNING user_id AS owner_id, revision, state_json, created_at, updated_at, NULL AS merged_user_id`,
    );
    this.userUpsertStmt = db.prepare(
      `INSERT INTO progress (user_id, revision, state_json, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         state_json = excluded.state_json,
         revision   = progress.revision + 1,
         updated_at = excluded.updated_at
       RETURNING user_id AS owner_id, revision, state_json, created_at, updated_at, NULL AS merged_user_id`,
    );
    this.userCasStmt = db.prepare(
      `UPDATE progress SET state_json = ?, revision = revision + 1, updated_at = ?
       WHERE user_id = ? AND revision = ?
       RETURNING user_id AS owner_id, revision, state_json, created_at, updated_at, NULL AS merged_user_id`,
    );
    this.deviceInsertStmt = db.prepare(
      `INSERT INTO device_progress (device_id, revision, state_json, created_at, updated_at, merged_user_id)
       VALUES (?, 1, ?, ?, ?, NULL)
       RETURNING device_id AS owner_id, revision, state_json, created_at, updated_at, merged_user_id`,
    );
    this.deviceUpsertStmt = db.prepare(
      `INSERT INTO device_progress (device_id, revision, state_json, created_at, updated_at, merged_user_id)
       VALUES (?, 1, ?, ?, ?, NULL)
       ON CONFLICT(device_id) DO UPDATE SET
         state_json = excluded.state_json,
         revision   = device_progress.revision + 1,
         updated_at = excluded.updated_at
       RETURNING device_id AS owner_id, revision, state_json, created_at, updated_at, merged_user_id`,
    );
    this.deviceCasStmt = db.prepare(
      `UPDATE device_progress SET state_json = ?, revision = revision + 1, updated_at = ?
       WHERE device_id = ? AND revision = ?
       RETURNING device_id AS owner_id, revision, state_json, created_at, updated_at, merged_user_id`,
    );
    this.deleteByUserStmt = db.prepare('DELETE FROM progress WHERE user_id = ?');
    this.deleteMergedDevicesStmt = db.prepare('DELETE FROM device_progress WHERE merged_user_id = ?');
    this.deleteByDeviceStmt = db.prepare('DELETE FROM device_progress WHERE device_id = ?');
    this.markMergedStmt = db.prepare(
      'UPDATE device_progress SET merged_user_id = ?, updated_at = ? WHERE device_id = ?',
    );
    this.deleteOldDevicesStmt = db.prepare('DELETE FROM device_progress WHERE updated_at < ?');
  }

  async get(owner: ProgressOwner): Promise<ProgressRecord | null> {
    const row = (
      owner.kind === 'user' ? this.getUserStmt.get(owner.id) : this.getDeviceStmt.get(owner.id)
    ) as unknown as ProgressRow | undefined;
    return row ? this.toRecord(owner.kind, owner.id, row) : null;
  }

  async save(input: SaveProgressInput): Promise<ProgressRecord> {
    const now = new Date().toISOString();
    const stateJson = JSON.stringify(input.state);
    const { owner, baseRevision } = input;

    if (owner.kind === 'user') {
      return this.saveWithStatements('user', owner.id, stateJson, now, baseRevision, {
        insert: this.userInsertStmt,
        upsert: this.userUpsertStmt,
        cas: this.userCasStmt,
      });
    }
    return this.saveWithStatements('device', owner.id, stateJson, now, baseRevision, {
      insert: this.deviceInsertStmt,
      upsert: this.deviceUpsertStmt,
      cas: this.deviceCasStmt,
    });
  }

  private async saveWithStatements(
    kind: 'user' | 'device',
    ownerId: string,
    stateJson: string,
    now: string,
    baseRevision: number | undefined,
    statements: { insert: StatementSync; upsert: StatementSync; cas: StatementSync },
  ): Promise<ProgressRecord> {
    if (baseRevision === undefined) {
      const row = statements.upsert.get(ownerId, stateJson, now, now) as unknown as ProgressRow | undefined;
      if (!row) throw AppError.internal('进度写入失败：未返回记录');
      return this.toRecord(kind, ownerId, row);
    }

    if (baseRevision === 0) {
      try {
        const row = statements.insert.get(ownerId, stateJson, now, now) as unknown as ProgressRow | undefined;
        if (!row) throw AppError.internal('进度创建失败：未返回记录');
        return this.toRecord(kind, ownerId, row);
      } catch (error) {
        if (isUniqueViolation(error)) {
          const current = await this.get({ kind, id: ownerId });
          throw conflict('进度已存在，无法按 baseRevision=0 创建', current?.revision ?? null);
        }
        throw error;
      }
    }

    const row = statements.cas.get(stateJson, now, ownerId, baseRevision) as unknown as ProgressRow | undefined;
    if (row) return this.toRecord(kind, ownerId, row);

    const current = await this.get({ kind, id: ownerId });
    throw conflict('进度已被其它端更新，请先拉取最新进度', current?.revision ?? null);
  }

  private toRecord(kind: 'user' | 'device', ownerId: string, row: ProgressRow): ProgressRecord {
    return {
      ownerKind: kind,
      ownerId,
      revision: Number(row.revision),
      state: JSON.parse(row.state_json) as ProgressState,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      mergedUserId: row.merged_user_id,
    };
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.deleteByUserStmt.run(userId);
    this.deleteMergedDevicesStmt.run(userId);
  }

  async deleteByDeviceId(deviceId: string): Promise<void> {
    this.deleteByDeviceStmt.run(deviceId);
  }

  async markDeviceMerged(deviceId: string, userId: string, at: string): Promise<void> {
    this.markMergedStmt.run(userId, at, deviceId);
  }

  async deleteDevicesUpdatedBefore(beforeIso: string): Promise<number> {
    const result = this.deleteOldDevicesStmt.run(beforeIso);
    return Number(result.changes);
  }
}

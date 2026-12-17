import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { LoginPlatform } from '../../domain/session.ts';
import type {
  CreateSessionInput,
  RotateSessionInput,
  SessionRecord,
  SessionRepository,
} from '../session.repository.ts';

const COLUMNS =
  'id, user_id, access_hash, refresh_hash, previous_refresh_hash, family_id, device_id, device_name, platform, created_at, last_used_at, access_expires_at, refresh_expires_at, rotated_at, revoked_at';

interface SessionRow {
  id: string;
  user_id: string;
  access_hash: string;
  refresh_hash: string;
  previous_refresh_hash: string | null;
  family_id: string;
  device_id: string;
  device_name: string | null;
  platform: LoginPlatform;
  created_at: string;
  last_used_at: string;
  access_expires_at: string;
  refresh_expires_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
}

function mapRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    accessHash: row.access_hash,
    refreshHash: row.refresh_hash,
    previousRefreshHash: row.previous_refresh_hash,
    familyId: row.family_id,
    deviceId: row.device_id,
    deviceName: row.device_name,
    platform: row.platform,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    accessExpiresAt: row.access_expires_at,
    refreshExpiresAt: row.refresh_expires_at,
    rotatedAt: row.rotated_at,
    revokedAt: row.revoked_at,
  };
}

export class SqliteSessionRepository implements SessionRepository {
  private readonly db: DatabaseSync;
  private readonly insertStmt: StatementSync;
  private readonly activeCountStmt: StatementSync;
  private readonly oldestActiveStmt: StatementSync;
  private readonly evictStmt: StatementSync;
  private readonly findByAccessStmt: StatementSync;
  private readonly findByRefreshStmt: StatementSync;
  private readonly rotateStmt: StatementSync;
  private readonly touchStmt: StatementSync;
  private readonly revokeStmt: StatementSync;
  private readonly revokeAllStmt: StatementSync;
  private readonly revokeFamilyStmt: StatementSync;
  private readonly listActiveStmt: StatementSync;
  private readonly deleteByUserStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.insertStmt = db.prepare(
      `INSERT INTO sessions (
         id, user_id, access_hash, refresh_hash, previous_refresh_hash, family_id, device_id, device_name,
         platform, created_at, last_used_at, access_expires_at, refresh_expires_at, rotated_at, revoked_at
       ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
    );
    this.activeCountStmt = db.prepare(
      `SELECT COUNT(*) AS total FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND refresh_expires_at > ?`,
    );
    this.oldestActiveStmt = db.prepare(
      `SELECT id FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND refresh_expires_at > ?
       ORDER BY last_used_at ASC, id ASC LIMIT 1`,
    );
    this.evictStmt = db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL');
    this.findByAccessStmt = db.prepare(`SELECT ${COLUMNS} FROM sessions WHERE access_hash = ?`);
    this.findByRefreshStmt = db.prepare(`SELECT ${COLUMNS} FROM sessions WHERE refresh_hash = ? OR previous_refresh_hash = ?`);
    this.rotateStmt = db.prepare(
      `UPDATE sessions SET
         previous_refresh_hash = refresh_hash,
         access_hash = ?, refresh_hash = ?, access_expires_at = ?, refresh_expires_at = ?,
         rotated_at = ?, last_used_at = ?
       WHERE refresh_hash = ? AND revoked_at IS NULL`,
    );
    this.touchStmt = db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?');
    this.revokeStmt = db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL');
    this.revokeAllStmt = db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL');
    this.revokeFamilyStmt = db.prepare(
      'UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL',
    );
    this.listActiveStmt = db.prepare(
      `SELECT ${COLUMNS} FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND refresh_expires_at > ?
       ORDER BY last_used_at DESC`,
    );
    this.deleteByUserStmt = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  }

  /**
   * 建会话并执行设备上限：整个「统计—踢最旧—插入」放在一个写事务里，
   * 避免两个并发登录都看到 2 个在线会话而同时插入第 3、4 个。
   */
  async createWithLimit(
    input: CreateSessionInput,
    maxActive: number,
  ): Promise<{ evictedSessionIds: string[] }> {
    const evictedSessionIds: string[] = [];
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (;;) {
        const count = this.activeCountStmt.get(input.userId, input.createdAt) as unknown as { total: number };
        if (Number(count?.total ?? 0) < maxActive) break;
        const oldest = this.oldestActiveStmt.get(input.userId, input.createdAt) as unknown as
          | { id: string }
          | undefined;
        if (!oldest) break;
        this.evictStmt.run(input.createdAt, oldest.id);
        evictedSessionIds.push(oldest.id);
      }

      this.insertStmt.run(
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
      );
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
    return { evictedSessionIds };
  }

  async findByAccessHash(accessHash: string): Promise<SessionRecord | null> {
    const row = this.findByAccessStmt.get(accessHash) as unknown as SessionRow | undefined;
    return row ? mapRow(row) : null;
  }

  async findByRefreshHash(refreshHash: string): Promise<SessionRecord | null> {
    const row = this.findByRefreshStmt.get(refreshHash, refreshHash) as unknown as SessionRow | undefined;
    return row ? mapRow(row) : null;
  }

  async rotate(input: RotateSessionInput): Promise<boolean> {
    const result = this.rotateStmt.run(
      input.accessHash,
      input.refreshHash,
      input.accessExpiresAt,
      input.refreshExpiresAt,
      input.rotatedAt,
      input.rotatedAt,
      input.currentRefreshHash,
    );
    return Number(result.changes) > 0;
  }

  async touch(id: string, lastUsedAt: string): Promise<void> {
    this.touchStmt.run(lastUsedAt, id);
  }

  async revoke(id: string, at: string): Promise<void> {
    this.revokeStmt.run(at, id);
  }

  async revokeAllByUserId(userId: string, at: string): Promise<void> {
    this.revokeAllStmt.run(at, userId);
  }

  async revokeFamily(familyId: string, at: string): Promise<void> {
    this.revokeFamilyStmt.run(at, familyId);
  }

  async listActiveByUserId(userId: string, nowIso: string): Promise<SessionRecord[]> {
    const rows = this.listActiveStmt.all(userId, nowIso) as unknown as SessionRow[];
    return rows.map(mapRow);
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.deleteByUserStmt.run(userId);
  }
}

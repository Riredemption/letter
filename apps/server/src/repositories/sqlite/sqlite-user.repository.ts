import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { UserRole, UserStatus } from '../../domain/user.ts';
import {
  DuplicateOpenIdError,
  type CreateUserInput,
  type ListUsersInput,
  type UserRecord,
  type UserRepository,
} from '../user.repository.ts';

const COLUMNS =
  'id, openid_hash, openid_enc, unionid_hash, unionid_enc, nickname, avatar_url, role, status, created_at, last_login_at, deletion_requested_at, deletion_scheduled_at';

interface UserRow {
  id: string;
  openid_hash: string;
  openid_enc: string;
  unionid_hash: string | null;
  unionid_enc: string | null;
  nickname: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
  deletion_requested_at: string | null;
  deletion_scheduled_at: string | null;
}

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    openIdHash: row.openid_hash,
    openIdEnc: row.openid_enc,
    unionIdHash: row.unionid_hash,
    unionIdEnc: row.unionid_enc,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    deletionRequestedAt: row.deletion_requested_at,
    deletionScheduledAt: row.deletion_scheduled_at,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

export class SqliteUserRepository implements UserRepository {
  private readonly findByIdStmt: StatementSync;
  private readonly findByOpenIdStmt: StatementSync;
  private readonly insertStmt: StatementSync;
  private readonly markLoginStmt: StatementSync;
  private readonly updateRoleStmt: StatementSync;
  private readonly listStmt: StatementSync;
  private readonly countStmt: StatementSync;
  private readonly pendingDeletionStmt: StatementSync;
  private readonly restoreStmt: StatementSync;
  private readonly dueDeletionStmt: StatementSync;
  private readonly deleteStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`);
    this.findByOpenIdStmt = db.prepare(`SELECT ${COLUMNS} FROM users WHERE openid_hash = ?`);
    this.insertStmt = db.prepare(
      `INSERT INTO users (
         id, openid_hash, openid_enc, unionid_hash, unionid_enc, nickname, avatar_url,
         role, status, created_at, last_login_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
       RETURNING ${COLUMNS}`,
    );
    this.markLoginStmt = db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?');
    this.updateRoleStmt = db.prepare('UPDATE users SET role = ? WHERE id = ?');
    this.listStmt = db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY created_at DESC, id LIMIT ? OFFSET ?`);
    this.countStmt = db.prepare('SELECT COUNT(*) AS total FROM users');
    this.pendingDeletionStmt = db.prepare(
      `UPDATE users SET status = 'pending_deletion', deletion_requested_at = ?, deletion_scheduled_at = ?
       WHERE id = ?`,
    );
    this.restoreStmt = db.prepare(
      `UPDATE users SET status = 'active', deletion_requested_at = NULL, deletion_scheduled_at = NULL
       WHERE id = ? AND status = 'pending_deletion'`,
    );
    this.dueDeletionStmt = db.prepare(
      `SELECT ${COLUMNS} FROM users
       WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL AND deletion_scheduled_at <= ?
       ORDER BY deletion_scheduled_at LIMIT ?`,
    );
    this.deleteStmt = db.prepare('DELETE FROM users WHERE id = ?');
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = this.findByIdStmt.get(id) as unknown as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  async findByOpenIdHash(openIdHash: string): Promise<UserRecord | null> {
    const row = this.findByOpenIdStmt.get(openIdHash) as unknown as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    try {
      const row = this.insertStmt.get(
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
      ) as unknown as UserRow | undefined;
      if (!row) throw new Error('用户创建失败：未返回记录');
      return mapRow(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicateOpenIdError();
      throw error;
    }
  }

  async markLogin(id: string, at: string): Promise<void> {
    this.markLoginStmt.run(at, id);
  }

  async updateRole(id: string, role: UserRole): Promise<void> {
    this.updateRoleStmt.run(role, id);
  }

  async list(input: ListUsersInput): Promise<UserRecord[]> {
    const rows = this.listStmt.all(input.limit, input.offset) as unknown as UserRow[];
    return rows.map(mapRow);
  }

  async count(): Promise<number> {
    const row = this.countStmt.get() as unknown as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  async markPendingDeletion(id: string, requestedAt: string, scheduledAt: string): Promise<void> {
    this.pendingDeletionStmt.run(requestedAt, scheduledAt, id);
  }

  async restoreActive(id: string): Promise<void> {
    this.restoreStmt.run(id);
  }

  async findDueDeletions(nowIso: string, limit: number): Promise<UserRecord[]> {
    const rows = this.dueDeletionStmt.all(nowIso, limit) as unknown as UserRow[];
    return rows.map(mapRow);
  }

  async deleteById(id: string): Promise<void> {
    this.deleteStmt.run(id);
  }
}

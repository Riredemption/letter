import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { UserRole } from '../../domain/user.ts';
import {
  DuplicatePhoneError,
  type CreateUserInput,
  type ListUsersInput,
  type UserRecord,
  type UserRepository,
} from '../user.repository.ts';

const COLUMNS = 'id, phone_hash, phone_enc, nickname, role, created_at, last_login_at';

interface UserRow {
  id: string;
  phone_hash: string;
  phone_enc: string;
  nickname: string | null;
  role: UserRole;
  created_at: string;
  last_login_at: string | null;
}

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    phoneHash: row.phone_hash,
    phoneEnc: row.phone_enc,
    nickname: row.nickname,
    role: row.role,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

export class SqliteUserRepository implements UserRepository {
  private readonly db: DatabaseSync;
  private readonly findByIdStmt: StatementSync;
  private readonly findByPhoneStmt: StatementSync;
  private readonly insertStmt: StatementSync;
  private readonly markLoginStmt: StatementSync;
  private readonly updateRoleStmt: StatementSync;
  private readonly listStmt: StatementSync;
  private readonly countStmt: StatementSync;
  private readonly deleteStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`);
    this.findByPhoneStmt = db.prepare(`SELECT ${COLUMNS} FROM users WHERE phone_hash = ?`);
    this.insertStmt = db.prepare(
      `INSERT INTO users (id, phone_hash, phone_enc, nickname, role, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
    );
    this.markLoginStmt = db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?');
    this.updateRoleStmt = db.prepare('UPDATE users SET role = ? WHERE id = ?');
    this.listStmt = db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY created_at DESC, id LIMIT ? OFFSET ?`);
    this.countStmt = db.prepare('SELECT COUNT(*) AS total FROM users');
    this.deleteStmt = db.prepare('DELETE FROM users WHERE id = ?');
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = this.findByIdStmt.get(id) as unknown as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  async findByPhoneHash(phoneHash: string): Promise<UserRecord | null> {
    const row = this.findByPhoneStmt.get(phoneHash) as unknown as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    try {
      const row = this.insertStmt.get(
        input.id,
        input.phoneHash,
        input.phoneEnc,
        input.nickname,
        input.role,
        input.createdAt,
        input.lastLoginAt,
      ) as unknown as UserRow | undefined;
      if (!row) throw new Error('用户创建失败：未返回记录');
      return mapRow(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicatePhoneError();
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

  async deleteById(id: string): Promise<void> {
    this.deleteStmt.run(id);
  }
}

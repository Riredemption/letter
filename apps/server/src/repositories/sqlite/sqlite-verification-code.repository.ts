import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type {
  CreateVerificationCodeInput,
  VerificationCodeRecord,
  VerificationCodeRepository,
} from '../verification-code.repository.ts';

const COLUMNS = 'id, phone_hash, code_hash, ip_hash, attempts, max_attempts, expires_at, consumed_at, created_at';

interface CodeRow {
  id: string;
  phone_hash: string;
  code_hash: string;
  ip_hash: string | null;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

function mapRow(row: CodeRow): VerificationCodeRecord {
  return {
    id: row.id,
    phoneHash: row.phone_hash,
    codeHash: row.code_hash,
    ipHash: row.ip_hash,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
    createdAt: row.created_at,
  };
}

export class SqliteVerificationCodeRepository implements VerificationCodeRepository {
  private readonly insertStmt: StatementSync;
  private readonly latestStmt: StatementSync;
  private readonly incrementStmt: StatementSync;
  private readonly consumeStmt: StatementSync;
  private readonly invalidateStmt: StatementSync;
  private readonly countPhoneStmt: StatementSync;
  private readonly countIpStmt: StatementSync;
  private readonly deleteStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.insertStmt = db.prepare(
      `INSERT INTO verification_codes
        (id, phone_hash, code_hash, ip_hash, attempts, max_attempts, expires_at, consumed_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, NULL, ?)`,
    );
    this.latestStmt = db.prepare(
      `SELECT ${COLUMNS} FROM verification_codes WHERE phone_hash = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    );
    this.incrementStmt = db.prepare(
      'UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ? RETURNING attempts',
    );
    this.consumeStmt = db.prepare(
      'UPDATE verification_codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL RETURNING id',
    );
    this.invalidateStmt = db.prepare(
      'UPDATE verification_codes SET consumed_at = ? WHERE phone_hash = ? AND consumed_at IS NULL',
    );
    this.countPhoneStmt = db.prepare(
      'SELECT COUNT(*) AS total FROM verification_codes WHERE phone_hash = ? AND created_at >= ?',
    );
    this.countIpStmt = db.prepare(
      'SELECT COUNT(*) AS total FROM verification_codes WHERE ip_hash = ? AND created_at >= ?',
    );
    this.deleteStmt = db.prepare('DELETE FROM verification_codes WHERE phone_hash = ?');
  }

  async create(input: CreateVerificationCodeInput): Promise<void> {
    this.insertStmt.run(
      input.id,
      input.phoneHash,
      input.codeHash,
      input.ipHash,
      input.maxAttempts,
      input.expiresAt,
      input.createdAt,
    );
  }

  async findLatestByPhone(phoneHash: string): Promise<VerificationCodeRecord | null> {
    const row = this.latestStmt.get(phoneHash) as unknown as CodeRow | undefined;
    return row ? mapRow(row) : null;
  }

  async incrementAttempts(id: string): Promise<number> {
    const row = this.incrementStmt.get(id) as unknown as { attempts: number } | undefined;
    return Number(row?.attempts ?? 0);
  }

  async consume(id: string, at: string): Promise<boolean> {
    const row = this.consumeStmt.get(at, id) as unknown as { id: string } | undefined;
    return Boolean(row);
  }

  async invalidateActive(phoneHash: string, at: string): Promise<void> {
    this.invalidateStmt.run(at, phoneHash);
  }

  async countSentSince(phoneHash: string, sinceIso: string): Promise<number> {
    const row = this.countPhoneStmt.get(phoneHash, sinceIso) as unknown as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  async countSentByIpSince(ipHash: string, sinceIso: string): Promise<number> {
    const row = this.countIpStmt.get(ipHash, sinceIso) as unknown as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  async deleteByPhoneHash(phoneHash: string): Promise<void> {
    this.deleteStmt.run(phoneHash);
  }
}

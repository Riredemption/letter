import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { ConsumeQuotaInput, QuotaRepository, QuotaUsageRecord } from '../quota.repository.ts';

const COLUMNS = 'user_id, quota_date, used, created_at, updated_at';

interface QuotaRow {
  user_id: string;
  quota_date: string;
  used: number;
  created_at: string;
  updated_at: string;
}

function mapRow(row: QuotaRow): QuotaUsageRecord {
  return {
    userId: row.user_id,
    date: row.quota_date,
    used: Number(row.used),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteQuotaRepository implements QuotaRepository {
  private readonly getStmt: StatementSync;
  private readonly consumeStmt: StatementSync;
  private readonly refundStmt: StatementSync;
  private readonly deleteStmt: StatementSync;

  constructor(db: DatabaseSync) {
    this.getStmt = db.prepare(`SELECT ${COLUMNS} FROM daily_quota WHERE user_id = ? AND quota_date = ?`);
    // 单条语句完成「不存在则插入 1，存在则 +1」，WHERE 保证并发下不会超过 limit
    this.consumeStmt = db.prepare(
      `INSERT INTO daily_quota (user_id, quota_date, used, created_at, updated_at)
       VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(user_id, quota_date) DO UPDATE SET
         used       = daily_quota.used + 1,
         updated_at = excluded.updated_at
       WHERE daily_quota.used < ?
       RETURNING ${COLUMNS}`,
    );
    this.refundStmt = db.prepare(
      `UPDATE daily_quota SET used = MAX(used - 1, 0), updated_at = ?
       WHERE user_id = ? AND quota_date = ?`,
    );
    this.deleteStmt = db.prepare('DELETE FROM daily_quota WHERE user_id = ?');
  }

  async get(userId: string, date: string): Promise<QuotaUsageRecord | null> {
    const row = this.getStmt.get(userId, date) as unknown as QuotaRow | undefined;
    return row ? mapRow(row) : null;
  }

  async consume(input: ConsumeQuotaInput): Promise<QuotaUsageRecord | null> {
    const row = this.consumeStmt.get(input.userId, input.date, input.now, input.now, input.limit) as unknown as
      | QuotaRow
      | undefined;
    return row ? mapRow(row) : null;
  }

  async refund(userId: string, date: string, now: string): Promise<void> {
    this.refundStmt.run(now, userId, date);
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.deleteStmt.run(userId);
  }
}

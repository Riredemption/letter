import type { ConsumeQuotaInput, QuotaRepository, QuotaUsageRecord } from '../quota.repository.ts';

function keyOf(userId: string, date: string): string {
  return `${userId}|${date}`;
}

export class MemoryQuotaRepository implements QuotaRepository {
  private readonly records: Map<string, QuotaUsageRecord>;

  constructor() {
    this.records = new Map();
  }

  async get(userId: string, date: string): Promise<QuotaUsageRecord | null> {
    const record = this.records.get(keyOf(userId, date));
    return record ? { ...record } : null;
  }

  async consume(input: ConsumeQuotaInput): Promise<QuotaUsageRecord | null> {
    // 检查与写入之间没有 await，单线程下即为原子操作
    const key = keyOf(input.userId, input.date);
    const existing = this.records.get(key);
    const used = existing?.used ?? 0;
    if (used >= input.limit) return null;

    const record: QuotaUsageRecord = existing
      ? { ...existing, used: used + 1, updatedAt: input.now }
      : { userId: input.userId, date: input.date, used: 1, createdAt: input.now, updatedAt: input.now };
    this.records.set(key, record);
    return { ...record };
  }

  async deleteByUserId(userId: string): Promise<void> {
    for (const [key, record] of this.records) {
      if (record.userId === userId) this.records.delete(key);
    }
  }
}

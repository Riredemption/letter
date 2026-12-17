export interface QuotaUsageRecord {
  userId: string;
  /** Asia/Shanghai 自然日，YYYY-MM-DD */
  date: string;
  used: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConsumeQuotaInput {
  userId: string;
  date: string;
  /** 当日上限；达到上限时不得成功 */
  limit: number;
  now: string;
}

export interface QuotaRepository {
  get(userId: string, date: string): Promise<QuotaUsageRecord | null>;
  /**
   * 原子扣减一次额度。
   * 返回扣减后的记录；已达上限（或并发竞争中失败）返回 null。
   */
  consume(input: ConsumeQuotaInput): Promise<QuotaUsageRecord | null>;
  deleteByUserId(userId: string): Promise<void>;
}

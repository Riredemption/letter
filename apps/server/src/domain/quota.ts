/** 额度所属身份：guest 为未登录访问（不发放额度），account 为登录用户 */
export type QuotaScope = 'guest' | 'account';

/** 每日免费额度：MVP 阶段每用户每天最多 5 局 */
export interface QuotaView {
  /** guest 表示未登录，此时 limit/used/remaining 均为 0 */
  scope: QuotaScope;
  /** 当日额度上限 */
  limit: number;
  used: number;
  remaining: number;
  /** 额度重置时间（ISO，Asia/Shanghai 次日 00:00） */
  resetAt: string;
  /** 额度所属自然日，格式 YYYY-MM-DD（Asia/Shanghai） */
  date: string;
  /** 管理员豁免时为 true */
  unlimited: boolean;
}

export const QUOTA_TIME_ZONE = 'Asia/Shanghai';

/** 中国无夏令时，固定 +08:00 偏移即可准确换算自然日 */
const OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * 计算某时刻所属的 Asia/Shanghai 自然日与次日零点。
 * 只做时区换算，不依赖外部时区库。
 */
export function quotaDay(now: Date): { date: string; resetAt: string } {
  const shifted = new Date(now.getTime() + OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  // 次日 00:00（Asia/Shanghai）换算回 UTC
  const nextMidnightUtc = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - OFFSET_MS;
  return { date, resetAt: new Date(nextMidnightUtc).toISOString() };
}

import type { AppConfig } from '../config/index.ts';
import { quotaDay, type QuotaView } from '../domain/quota.ts';
import type { SessionIdentity } from '../domain/session.ts';
import { AppError } from '../errors/app-error.ts';
import type { QuotaRepository } from '../repositories/quota.repository.ts';
import type { Clock } from '../utils/clock.ts';

export interface QuotaServiceDeps {
  config: AppConfig;
  quota: QuotaRepository;
  clock: Clock;
}

/**
 * 每日免费额度：MVP 每用户每天（Asia/Shanghai 自然日）最多 N 局。
 * 扣减依赖 repository 的原子操作，并发下不会超过上限。
 */
export class QuotaService {
  private readonly config: AppConfig;
  private readonly quota: QuotaRepository;
  private readonly clock: Clock;

  constructor(deps: QuotaServiceDeps) {
    this.config = deps.config;
    this.quota = deps.quota;
    this.clock = deps.clock;
  }

  /** 未登录访问返回 scope=guest：不发放额度，前端据此提示登录 */
  async status(identity: SessionIdentity | null): Promise<QuotaView> {
    const now = this.clock.now();
    const day = quotaDay(now);
    if (!identity) {
      return { scope: 'guest', limit: 0, used: 0, remaining: 0, resetAt: day.resetAt, date: day.date, unlimited: false };
    }
    const record = await this.quota.get(identity.userId, day.date);
    return this.toView(day, record?.used ?? 0, identity);
  }

  async consume(identity: SessionIdentity): Promise<QuotaView & { consumed: boolean }> {
    const now = this.clock.now();
    const day = quotaDay(now);
    const limit = this.config.quota.dailyLimit;

    if (this.isUnlimited(identity)) {
      const record = await this.quota.get(identity.userId, day.date);
      return { ...this.toView(day, record?.used ?? 0, identity), consumed: true };
    }

    const record = await this.quota.consume({
      userId: identity.userId,
      date: day.date,
      limit,
      now: now.toISOString(),
    });

    if (!record) {
      const current = await this.quota.get(identity.userId, day.date);
      const used = current?.used ?? limit;
      throw new AppError('DAILY_LIMIT_REACHED', '今日免费局数已用完，明天再来', {
        status: 429,
        code: 'DAILY_LIMIT_REACHED',
        details: { limit, used, remaining: 0, resetAt: day.resetAt },
        headers: { 'Retry-After': String(this.secondsUntilReset(day.resetAt, now)) },
      });
    }

    return { ...this.toView(day, record.used, identity), consumed: true };
  }

  /**
   * 生成剧本失败时退回一次额度。
   * 管理员豁免本来就不落额度记录，重试这里是无害的空操作。
   */
  async refund(userId: string): Promise<void> {
    const now = this.clock.now();
    const day = quotaDay(now);
    await this.quota.refund(userId, day.date, now.toISOString());
  }

  private isUnlimited(identity: SessionIdentity): boolean {
    return identity.role === 'admin' && this.config.quota.adminUnlimited;
  }

  private toView(day: { date: string; resetAt: string }, used: number, identity: SessionIdentity): QuotaView {
    const limit = this.config.quota.dailyLimit;
    return {
      scope: 'account',
      limit,
      used,
      remaining: Math.max(limit - used, 0),
      resetAt: day.resetAt,
      date: day.date,
      unlimited: this.isUnlimited(identity),
    };
  }

  private secondsUntilReset(resetAt: string, now: Date): number {
    const diff = Math.ceil((Date.parse(resetAt) - now.getTime()) / 1000);
    return Math.max(diff, 1);
  }
}

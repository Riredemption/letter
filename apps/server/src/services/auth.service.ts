import type { AppConfig } from '../config/index.ts';
import { maskPhone, normalizePhone, normalizeVerificationCode } from '../domain/phone.ts';
import type { SessionIdentity } from '../domain/session.ts';
import type { AdminUserList, PublicUser, UserRole } from '../domain/user.ts';
import { AppError } from '../errors/app-error.ts';
import type { ProgressRepository } from '../repositories/progress.repository.ts';
import type { QuotaRepository } from '../repositories/quota.repository.ts';
import type { SessionRepository } from '../repositories/session.repository.ts';
import { DuplicatePhoneError, type UserRecord, type UserRepository } from '../repositories/user.repository.ts';
import type { VerificationCodeRepository } from '../repositories/verification-code.repository.ts';
import {
  decryptPhone,
  encryptPhone,
  generateId,
  generateSessionToken,
  generateVerificationCode,
  hashCode,
  hashIp,
  hashPhone,
  hashToken,
  safeEqualHex,
  type SecurityContext,
} from '../security/crypto.ts';
import type { Clock } from '../utils/clock.ts';
import type { Logger } from '../utils/logger.ts';
import type { SmsSender } from './sms/sms-sender.ts';

export interface AuthServiceDeps {
  config: AppConfig;
  security: SecurityContext;
  logger: Logger;
  clock: Clock;
  sms: SmsSender;
  users: UserRepository;
  codes: VerificationCodeRepository;
  sessions: SessionRepository;
  progress: ProgressRepository;
  quota: QuotaRepository;
}

export interface SendCodeResult {
  expiresInSeconds: number;
  resendAfterSeconds: number;
  /** 仅开发模式返回，方便本地联调；生产环境不下发 */
  devCode?: string;
}

export interface LoginResult {
  token: string;
  expiresAt: string;
  isNewUser: boolean;
  user: PublicUser;
}

/**
 * 手机号 + 短信验证码的注册登录与会话管理。
 * 无密码体系；验证码一次性、有有效期与错误次数上限；会话滑动续期。
 */
export class AuthService {
  private readonly config: AppConfig;
  private readonly security: SecurityContext;
  private readonly logger: Logger;
  private readonly clock: Clock;
  private readonly sms: SmsSender;
  private readonly users: UserRepository;
  private readonly codes: VerificationCodeRepository;
  private readonly sessions: SessionRepository;
  private readonly progress: ProgressRepository;
  private readonly quota: QuotaRepository;
  private readonly exposeDevCode: boolean;

  constructor(deps: AuthServiceDeps) {
    this.config = deps.config;
    this.security = deps.security;
    this.logger = deps.logger;
    this.clock = deps.clock;
    this.sms = deps.sms;
    this.users = deps.users;
    this.codes = deps.codes;
    this.sessions = deps.sessions;
    this.progress = deps.progress;
    this.quota = deps.quota;
    this.exposeDevCode = deps.config.sms.driver === 'dev' && deps.config.nodeEnv !== 'production';
  }

  async sendCode(input: { phone: unknown; ip: string | null }): Promise<SendCodeResult> {
    const phone = normalizePhone(input.phone);
    const phoneHash = hashPhone(phone, this.security.authSecret);
    const ipHash = input.ip ? hashIp(input.ip, this.security.authSecret) : null;
    const nowMs = this.clock.now().getTime();
    const policy = this.config.verification;

    const latest = await this.codes.findLatestByPhone(phoneHash);
    if (latest) {
      const elapsedSeconds = (nowMs - Date.parse(latest.createdAt)) / 1000;
      if (elapsedSeconds < policy.sendCooldownSeconds) {
        throw this.rateLimited('cooldown', Math.ceil(policy.sendCooldownSeconds - elapsedSeconds));
      }
    }

    const hourAgo = new Date(nowMs - 60 * 60 * 1000).toISOString();
    const sentThisHour = await this.codes.countSentSince(phoneHash, hourAgo);
    if (sentThisHour >= policy.maxPerHour) throw this.rateLimited('phone_hour', 3600);

    if (ipHash) {
      const sentByIp = await this.codes.countSentByIpSince(ipHash, hourAgo);
      if (sentByIp >= policy.maxPerIpPerHour) throw this.rateLimited('ip_hour', 3600);
    }

    await this.codes.invalidateActive(phoneHash, new Date(nowMs).toISOString());

    const code = generateVerificationCode();
    const createdAt = new Date(nowMs).toISOString();
    await this.codes.create({
      id: generateId(),
      phoneHash,
      codeHash: hashCode(phoneHash, code, this.security.authSecret),
      ipHash,
      maxAttempts: policy.maxAttempts,
      expiresAt: new Date(nowMs + policy.codeTtlSeconds * 1000).toISOString(),
      createdAt,
    });

    await this.sms.send({ phone, code, expiresInSeconds: policy.codeTtlSeconds });
    this.logger.info('verification_code_sent', {
      phoneMasked: maskPhone(phone),
      expiresInSeconds: policy.codeTtlSeconds,
    });

    const result: SendCodeResult = {
      expiresInSeconds: policy.codeTtlSeconds,
      resendAfterSeconds: policy.sendCooldownSeconds,
    };
    if (this.exposeDevCode) result.devCode = code;
    return result;
  }

  async verify(input: { phone: unknown; code: unknown; ip: string | null }): Promise<LoginResult> {
    const phone = normalizePhone(input.phone);
    const code = normalizeVerificationCode(input.code);
    const phoneHash = hashPhone(phone, this.security.authSecret);
    const nowMs = this.clock.now().getTime();
    const nowIso = new Date(nowMs).toISOString();

    const record = await this.codes.findLatestByPhone(phoneHash);
    if (!record) throw AppError.badRequest('CODE_INVALID', '验证码不正确或已失效');
    if (record.consumedAt) throw AppError.badRequest('CODE_INVALID', '验证码已使用，请重新获取');
    if (Date.parse(record.expiresAt) <= nowMs) {
      throw new AppError('CODE_EXPIRED', '验证码已过期，请重新获取', { status: 400, code: 'CODE_EXPIRED' });
    }
    if (record.attempts >= record.maxAttempts) {
      throw this.attemptsExceeded(record.maxAttempts);
    }

    const expected = record.codeHash;
    const actual = hashCode(phoneHash, code, this.security.authSecret);
    if (!safeEqualHex(expected, actual)) {
      const attempts = await this.codes.incrementAttempts(record.id);
      const remaining = Math.max(record.maxAttempts - attempts, 0);
      if (remaining === 0) throw this.attemptsExceeded(record.maxAttempts);
      throw AppError.badRequest('CODE_INVALID', '验证码不正确', { remainingAttempts: remaining });
    }

    const consumed = await this.codes.consume(record.id, nowIso);
    if (!consumed) throw AppError.badRequest('CODE_INVALID', '验证码已使用，请重新获取');

    const isAdminPhone = this.config.auth.adminPhones.includes(phone);
    const user = await this.findOrCreateUser(phone, phoneHash, isAdminPhone, nowIso);

    const token = generateSessionToken();
    const expiresAt = new Date(nowMs + this.config.session.ttlSeconds * 1000).toISOString();
    await this.sessions.create({
      id: generateId(),
      userId: user.record.id,
      tokenHash: hashToken(token),
      createdAt: nowIso,
      lastUsedAt: nowIso,
      expiresAt,
    });

    this.logger.info('user_login', {
      userId: user.record.id,
      isNewUser: user.isNewUser,
      role: user.record.role,
      ipHash: input.ip ? hashIp(input.ip, this.security.authSecret).slice(0, 8) : null,
    });

    return {
      token,
      expiresAt,
      isNewUser: user.isNewUser,
      user: this.toPublicUser(user.record),
    };
  }

  /** 会话校验 + 滑动续期（写入按 touchIntervalSeconds 节流） */
  async resolveSession(token: string): Promise<SessionIdentity> {
    const session = await this.sessions.findByTokenHash(hashToken(token));
    if (!session || session.revokedAt) throw AppError.unauthorized('登录状态已失效，请重新登录');

    const nowMs = this.clock.now().getTime();
    if (Date.parse(session.expiresAt) <= nowMs) throw AppError.sessionExpired();

    const user = await this.users.findById(session.userId);
    if (!user) throw AppError.unauthorized('账号不存在或已注销');

    if (nowMs - Date.parse(session.lastUsedAt) >= this.config.session.touchIntervalSeconds * 1000) {
      const expiresAt = new Date(nowMs + this.config.session.ttlSeconds * 1000).toISOString();
      await this.sessions.touch(session.id, new Date(nowMs).toISOString(), expiresAt);
      session.expiresAt = expiresAt;
    }

    return {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      expiresAt: session.expiresAt,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId, new Date(this.clock.now().getTime()).toISOString());
    this.logger.info('user_logout', { sessionId });
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('USER_NOT_FOUND', '账号不存在', { status: 404, code: 'USER_NOT_FOUND' });
    return this.toPublicUser(user);
  }

  /** 注销账号：按依赖顺序清理进度、额度、会话、验证码与用户记录 */
  async deleteAccount(userId: string): Promise<void> {
    const user = await this.users.findById(userId);
    await this.progress.deleteByUserId(userId);
    await this.quota.deleteByUserId(userId);
    await this.sessions.deleteByUserId(userId);
    if (user) await this.codes.deleteByPhoneHash(user.phoneHash);
    await this.users.deleteById(userId);
    this.logger.info('account_deleted', { userId, hadUser: Boolean(user) });
  }

  async listUsers(input: { limit: number; offset: number }): Promise<AdminUserList> {
    const [records, total] = await Promise.all([this.users.list(input), this.users.count()]);
    return { total, limit: input.limit, offset: input.offset, items: records.map((record) => this.toPublicUser(record)) };
  }

  private async findOrCreateUser(
    phone: string,
    phoneHash: string,
    isAdminPhone: boolean,
    nowIso: string,
  ): Promise<{ record: UserRecord; isNewUser: boolean }> {
    const existing = await this.users.findByPhoneHash(phoneHash);
    if (existing) {
      let record = existing;
      if (isAdminPhone && existing.role !== 'admin') {
        await this.users.updateRole(existing.id, 'admin');
        record = { ...existing, role: 'admin' };
        this.logger.info('user_role_promoted', { userId: existing.id, role: 'admin' });
      }
      await this.users.markLogin(record.id, nowIso);
      return { record: { ...record, lastLoginAt: nowIso }, isNewUser: false };
    }

    try {
      const record = await this.users.create({
        id: generateId(),
        phoneHash,
        phoneEnc: encryptPhone(phone, this.security.phoneKey),
        nickname: null,
        role: isAdminPhone ? 'admin' : 'member',
        createdAt: nowIso,
        lastLoginAt: nowIso,
      });
      return { record, isNewUser: true };
    } catch (error) {
      if (error instanceof DuplicatePhoneError) {
        const record = await this.users.findByPhoneHash(phoneHash);
        if (record) return { record, isNewUser: false };
      }
      throw error;
    }
  }

  private toPublicUser(record: UserRecord): PublicUser {
    let phoneMasked = '****';
    try {
      phoneMasked = maskPhone(decryptPhone(record.phoneEnc, this.security.phoneKey));
    } catch (error) {
      this.logger.error('phone_decrypt_failed', { userId: record.id, error });
    }
    return {
      id: record.id,
      nickname: record.nickname,
      role: record.role as UserRole,
      phoneMasked,
      createdAt: record.createdAt,
      lastLoginAt: record.lastLoginAt,
    };
  }

  private rateLimited(scope: string, retryAfterSeconds: number): AppError {
    return new AppError('RATE_LIMITED', '操作过于频繁，请稍后再试', {
      status: 429,
      code: 'RATE_LIMITED',
      details: { scope, retryAfterSeconds },
      headers: { 'Retry-After': String(Math.max(Math.ceil(retryAfterSeconds), 1)) },
    });
  }

  private attemptsExceeded(maxAttempts: number): AppError {
    return new AppError('CODE_ATTEMPTS_EXCEEDED', '验证码错误次数过多，请重新获取', {
      status: 429,
      code: 'CODE_ATTEMPTS_EXCEEDED',
      details: { maxAttempts },
    });
  }
}

import type { AppConfig } from '../config/index.ts';
import type { SessionIdentity } from '../domain/session.ts';
import { LOGIN_PLATFORM_INPUTS, normalizeLoginPlatform, type LoginPlatform } from '../domain/session.ts';
import type { AdminUserList, PublicUser, UserRole } from '../domain/user.ts';
import { AppError } from '../errors/app-error.ts';
import type { GameRepository } from '../repositories/game.repository.ts';
import type { QuotaRepository } from '../repositories/quota.repository.ts';
import type { SessionRepository } from '../repositories/session.repository.ts';
import { DuplicateOpenIdError, type UserRecord, type UserRepository } from '../repositories/user.repository.ts';
import {
  decryptIdentifier,
  encryptIdentifier,
  generateId,
  generateSessionToken,
  hashOpenId,
  hashToken,
  hashUnionId,
  maskOpenId,
  type SecurityContext,
} from '../security/crypto.ts';
import type { Clock } from '../utils/clock.ts';
import type { Logger } from '../utils/logger.ts';
import type { ProgressService } from './progress.service.ts';
import type { WechatProvider } from './wechat/wechat-provider.ts';

export interface AuthServiceDeps {
  config: AppConfig;
  security: SecurityContext;
  logger: Logger;
  clock: Clock;
  wechat: WechatProvider;
  users: UserRepository;
  sessions: SessionRepository;
  quota: QuotaRepository;
  games: GameRepository;
  progress: ProgressService;
}

export interface TokenPair {
  tokenType: 'Bearer';
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
}

export interface SessionView {
  id: string;
  deviceId: string;
  platform: LoginPlatform;
}

export interface LoginResult extends TokenPair {
  isNewUser: boolean;
  user: PublicUser;
  session: SessionView;
  progress: { merged: boolean; revision: number } | null;
}

export interface RefreshResult extends TokenPair {
  user: PublicUser;
  session: SessionView;
}

export interface DeletionRequestResult {
  status: 'pending_deletion';
  requestedAt: string;
  scheduledAt: string;
  coolingDays: number;
}

export interface WechatLoginInput {
  code: unknown;
  platform: unknown;
  deviceId?: unknown;
  deviceName?: unknown;
  nickname?: unknown;
  avatarUrl?: unknown;
}

/**
 * 微信授权登录 + access/refresh 双令牌会话。
 * 账号标识（openid/unionid）加密落库，查询走 HMAC 唯一索引；
 * 令牌与验证码一样只存哈希，明文只在响应里出现一次。
 */
export class AuthService {
  private readonly config: AppConfig;
  private readonly security: SecurityContext;
  private readonly logger: Logger;
  private readonly clock: Clock;
  private readonly wechat: WechatProvider;
  private readonly users: UserRepository;
  private readonly sessions: SessionRepository;
  private readonly quota: QuotaRepository;
  private readonly games: GameRepository;
  private readonly progress: ProgressService;

  constructor(deps: AuthServiceDeps) {
    this.config = deps.config;
    this.security = deps.security;
    this.logger = deps.logger;
    this.clock = deps.clock;
    this.wechat = deps.wechat;
    this.users = deps.users;
    this.sessions = deps.sessions;
    this.quota = deps.quota;
    this.games = deps.games;
    this.progress = deps.progress;
  }

  async wechatLogin(input: WechatLoginInput): Promise<LoginResult> {
    const code = readRequiredString(input.code, 'code', 512);
    const platform = readPlatform(input.platform);
    const deviceId = readOptionalString(input.deviceId, 'deviceId', 128) ?? generateId();
    const deviceName = readOptionalString(input.deviceName, 'deviceName', 120);
    const nickname = readOptionalString(input.nickname, 'nickname', 40);
    const avatarUrl = readOptionalString(input.avatarUrl, 'avatarUrl', 500);

    // 每次登录前清理到期的注销账号，避免过期数据继续占用 openid
    await this.purgeDueDeletions();

    const wechatSession = await this.wechat.exchangeCode({ code, platform });
    const openIdHash = hashOpenId(wechatSession.openId, this.security.authSecret);
    const nowIso = new Date(this.clock.now().getTime()).toISOString();
    const isAdmin = this.config.auth.adminOpenIds.includes(wechatSession.openId);

    const { record, isNewUser, restored } = await this.findOrCreateUser(
      wechatSession,
      openIdHash,
      isAdmin,
      nowIso,
      nickname,
      avatarUrl,
    );

    if (record.status === 'banned') {
      throw new AppError('FORBIDDEN', '该账号已被停用', { status: 403, code: 'FORBIDDEN' });
    }

    const tokens = await this.issueSession({
      user: record,
      deviceId,
      deviceName,
      platform,
      nowIso,
    });

    const mergeResult = await this.progress.mergeDeviceIntoUser(record.id, deviceId);

    this.logger.info('user_login', {
      userId: record.id,
      isNewUser,
      restored,
      role: record.role,
      platform,
      deviceId,
      evictedSessions: tokens.evictedSessionIds.length,
      progressMerged: mergeResult.merged,
    });

    return {
      ...tokens.pair,
      isNewUser,
      user: this.toPublicUser(record),
      session: { id: tokens.sessionId, deviceId, platform },
      progress: { merged: mergeResult.merged, revision: mergeResult.revision },
    };
  }

  /** 刷新令牌：每次刷新都轮换 access 与 refresh；旧 refresh 再次使用视为泄露，吊销整族 */
  async refresh(refreshTokenInput: unknown): Promise<RefreshResult> {
    const refreshToken = readRequiredString(refreshTokenInput, 'refreshToken', 512);
    const nowMs = this.clock.now().getTime();
    const nowIso = new Date(nowMs).toISOString();
    const refreshHash = hashToken(refreshToken);
    const session = await this.sessions.findByRefreshHash(refreshHash);

    if (!session) throw AppError.sessionExpired();
    if (session.revokedAt !== null) throw AppError.sessionExpired();

    // 命中的是「上一次已被轮换掉」的 refresh：判定为重放，吊销整族
    if (session.refreshHash !== refreshHash) {
      await this.sessions.revokeFamily(session.familyId, nowIso);
      this.logger.warn('refresh_token_reused', { userId: session.userId, familyId: session.familyId });
      throw AppError.sessionExpired();
    }
    if (Date.parse(session.refreshExpiresAt) <= nowMs) throw AppError.sessionExpired();

    const user = await this.users.findById(session.userId);
    if (!user || user.status !== 'active') throw AppError.sessionExpired();

    const accessToken = generateSessionToken();
    const refreshTokenNext = generateSessionToken();
    const accessExpiresAt = new Date(nowMs + this.config.session.accessTtlSeconds * 1000).toISOString();
    const refreshExpiresAt = new Date(nowMs + this.config.session.refreshTtlSeconds * 1000).toISOString();

    const rotated = await this.sessions.rotate({
      currentRefreshHash: session.refreshHash,
      accessHash: hashToken(accessToken),
      refreshHash: hashToken(refreshTokenNext),
      accessExpiresAt,
      refreshExpiresAt,
      rotatedAt: nowIso,
    });

    if (!rotated) {
      await this.sessions.revokeFamily(session.familyId, nowIso);
      this.logger.warn('refresh_rotate_conflict', { userId: session.userId, familyId: session.familyId });
      throw AppError.sessionExpired();
    }

    return {
      tokenType: 'Bearer',
      accessToken,
      refreshToken: refreshTokenNext,
      accessExpiresAt,
      refreshExpiresAt,
      user: this.toPublicUser(user),
      session: { id: session.id, deviceId: session.deviceId, platform: session.platform },
    };
  }

  /** access token 校验；access 过期返回 SESSION_EXPIRED，客户端据此走 refresh */
  async resolveSession(accessToken: string): Promise<SessionIdentity> {
    const session = await this.sessions.findByAccessHash(hashToken(accessToken));
    if (!session || session.revokedAt !== null) throw AppError.unauthorized('登录状态已失效，请重新登录');

    const nowMs = this.clock.now().getTime();
    if (Date.parse(session.accessExpiresAt) <= nowMs) throw AppError.sessionExpired();

    const user = await this.users.findById(session.userId);
    if (!user || user.status !== 'active') throw AppError.unauthorized('账号不存在或已注销');

    if (nowMs - Date.parse(session.lastUsedAt) >= this.config.session.touchIntervalSeconds * 1000) {
      await this.sessions.touch(session.id, new Date(nowMs).toISOString());
    }

    return {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      deviceId: session.deviceId,
      platform: session.platform,
      accessExpiresAt: session.accessExpiresAt,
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

  /** 注销申请：进入 15 天冷静期，立即吊销全部会话；期内重新登录即撤销 */
  async requestDeletion(userId: string): Promise<DeletionRequestResult> {
    const nowMs = this.clock.now().getTime();
    const coolingDays = this.config.account.deletionCoolingDays;
    const requestedAt = new Date(nowMs).toISOString();
    const scheduledAt = new Date(nowMs + coolingDays * 24 * 3600 * 1000).toISOString();

    const user = await this.users.findById(userId);
    if (!user) throw new AppError('USER_NOT_FOUND', '账号不存在', { status: 404, code: 'USER_NOT_FOUND' });

    await this.users.markPendingDeletion(userId, requestedAt, scheduledAt);
    await this.sessions.revokeAllByUserId(userId, requestedAt);
    this.logger.info('account_deletion_requested', { userId, scheduledAt, coolingDays });

    return { status: 'pending_deletion', requestedAt, scheduledAt, coolingDays };
  }

  /** 到期物理删除：进度、额度、对局、会话、用户记录一并清理 */
  async purgeDueDeletions(): Promise<number> {
    const nowIso = new Date(this.clock.now().getTime()).toISOString();
    const due = await this.users.findDueDeletions(nowIso, 100);
    let purged = 0;
    for (const user of due) {
      await this.progress.deleteByUserId(user.id);
      await this.quota.deleteByUserId(user.id);
      await this.games.deleteByUserId(user.id);
      await this.sessions.deleteByUserId(user.id);
      await this.users.deleteById(user.id);
      purged += 1;
      this.logger.info('account_purged', { userId: user.id });
    }
    return purged;
  }

  async listUsers(input: { limit: number; offset: number }): Promise<AdminUserList> {
    const [records, total] = await Promise.all([this.users.list(input), this.users.count()]);
    return { total, limit: input.limit, offset: input.offset, items: records.map((record) => this.toPublicUser(record)) };
  }

  private async issueSession(input: {
    user: UserRecord;
    deviceId: string;
    deviceName: string | null;
    platform: LoginPlatform;
    nowIso: string;
  }): Promise<{ pair: TokenPair; sessionId: string; evictedSessionIds: string[] }> {
    const accessToken = generateSessionToken();
    const refreshToken = generateSessionToken();
    const nowMs = Date.parse(input.nowIso);
    const accessExpiresAt = new Date(nowMs + this.config.session.accessTtlSeconds * 1000).toISOString();
    const refreshExpiresAt = new Date(nowMs + this.config.session.refreshTtlSeconds * 1000).toISOString();
    const sessionId = generateId();

    const { evictedSessionIds } = await this.sessions.createWithLimit(
      {
        id: sessionId,
        userId: input.user.id,
        accessHash: hashToken(accessToken),
        refreshHash: hashToken(refreshToken),
        familyId: generateId(),
        deviceId: input.deviceId,
        deviceName: input.deviceName,
        platform: input.platform,
        createdAt: input.nowIso,
        lastUsedAt: input.nowIso,
        accessExpiresAt,
        refreshExpiresAt,
      },
      this.config.session.maxDevices,
    );

    return {
      pair: { tokenType: 'Bearer', accessToken, refreshToken, accessExpiresAt, refreshExpiresAt },
      sessionId,
      evictedSessionIds,
    };
  }

  private async findOrCreateUser(
    wechatSession: { openId: string; unionId: string | null },
    openIdHash: string,
    isAdmin: boolean,
    nowIso: string,
    nickname: string | null,
    avatarUrl: string | null,
  ): Promise<{ record: UserRecord; isNewUser: boolean; restored: boolean }> {
    const existing = await this.users.findByOpenIdHash(openIdHash);
    if (existing) {
      let record = existing;
      let restored = false;

      if (existing.status === 'pending_deletion') {
        await this.users.restoreActive(existing.id);
        record = {
          ...existing,
          status: 'active',
          deletionRequestedAt: null,
          deletionScheduledAt: null,
        };
        restored = true;
        this.logger.info('account_deletion_cancelled', { userId: existing.id });
      }

      if (isAdmin && record.role !== 'admin') {
        await this.users.updateRole(record.id, 'admin');
        record = { ...record, role: 'admin' };
        this.logger.info('user_role_promoted', { userId: record.id, role: 'admin' });
      }

      await this.users.markLogin(record.id, nowIso);
      return { record: { ...record, lastLoginAt: nowIso }, isNewUser: false, restored };
    }

    try {
      const record = await this.users.create({
        id: generateId(),
        openIdHash,
        openIdEnc: encryptIdentifier(wechatSession.openId, this.security.idKey),
        unionIdHash: wechatSession.unionId
          ? hashUnionId(wechatSession.unionId, this.security.authSecret)
          : null,
        unionIdEnc: wechatSession.unionId ? encryptIdentifier(wechatSession.unionId, this.security.idKey) : null,
        nickname,
        avatarUrl,
        role: isAdmin ? 'admin' : 'member',
        createdAt: nowIso,
        lastLoginAt: nowIso,
      });
      return { record, isNewUser: true, restored: false };
    } catch (error) {
      if (error instanceof DuplicateOpenIdError) {
        const record = await this.users.findByOpenIdHash(openIdHash);
        if (record) return { record, isNewUser: false, restored: false };
      }
      throw error;
    }
  }

  private toPublicUser(record: UserRecord): PublicUser {
    let openidMasked = '****';
    try {
      openidMasked = maskOpenId(decryptIdentifier(record.openIdEnc, this.security.idKey));
    } catch (error) {
      this.logger.error('openid_decrypt_failed', { userId: record.id, error });
    }
    return {
      id: record.id,
      nickname: record.nickname,
      avatarUrl: record.avatarUrl,
      role: record.role as UserRole,
      status: record.status,
      openidMasked,
      createdAt: record.createdAt,
      lastLoginAt: record.lastLoginAt,
      deletionScheduledAt: record.deletionScheduledAt,
    };
  }
}

function readRequiredString(raw: unknown, field: string, maxLength: number): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 需为非空字符串`, { field });
  }
  const value = raw.trim();
  if (value.length > maxLength) {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 长度不能超过 ${maxLength}`, { field });
  }
  return value;
}

function readOptionalString(raw: unknown, field: string, maxLength: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 需为字符串`, { field });
  }
  const value = raw.trim();
  if (value === '') return null;
  if (value.length > maxLength) {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 长度不能超过 ${maxLength}`, { field });
  }
  return value;
}

function readPlatform(raw: unknown): LoginPlatform {
  const platform = normalizeLoginPlatform(raw);
  if (!platform) {
    throw AppError.badRequest('VALIDATION_FAILED', `platform 需为 ${LOGIN_PLATFORM_INPUTS.join('、')} 之一`, {
      field: 'platform',
      allowed: [...LOGIN_PLATFORM_INPUTS],
    });
  }
  return platform;
}

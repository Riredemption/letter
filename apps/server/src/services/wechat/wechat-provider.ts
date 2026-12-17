import type { AppConfig } from '../../config/index.ts';
import type { LoginPlatform } from '../../domain/session.ts';
import { AppError } from '../../errors/app-error.ts';
import { sha256Hex } from '../../security/crypto.ts';
import type { Logger } from '../../utils/logger.ts';

export interface WechatSession {
  openId: string;
  unionId: string | null;
  /** 会话密钥只用于服务端解密手机号等能力，当前不落库、不下发、不记日志 */
  sessionKey: string | null;
}

export interface WechatProvider {
  readonly driver: 'mock' | 'real';
  exchangeCode(input: { code: string; platform: LoginPlatform }): Promise<WechatSession>;
}

/** 开发/测试用：不请求微信，按 code 派生稳定 openid，便于反复登录同一账号 */
export class MockWechatProvider implements WechatProvider {
  readonly driver = 'mock' as const;
  private readonly fixedOpenId: string | null;

  constructor(fixedOpenId: string | null = null) {
    this.fixedOpenId = fixedOpenId;
  }

  async exchangeCode(input: { code: string; platform: LoginPlatform }): Promise<WechatSession> {
    const code = input.code.trim();
    if (code === '') throw wechatCodeInvalid('code 不能为空');
    if (code.length > 128) throw wechatCodeInvalid('code 过长');

    // WECHAT_MOCK_FIXED_OPENID：本机联调时让所有 code 都落到同一个账号
    if (this.fixedOpenId) return { openId: this.fixedOpenId, unionId: null, sessionKey: null };

    // mock:admin 固定映射到 ADMIN_OPENIDS=mock-admin，方便本地验证管理接口
    if (code === 'mock:admin') return { openId: 'mock-admin', unionId: null, sessionKey: null };

    return {
      openId: `mock-${input.platform}-${sha256Hex(code).slice(0, 16)}`,
      unionId: null,
      sessionKey: null,
    };
  }
}

interface JsCode2SessionResponse {
  openid?: unknown;
  unionid?: unknown;
  session_key?: unknown;
  errcode?: unknown;
  errmsg?: unknown;
}

/** 微信 jscode2session：小程序与公众号 H5 共用同一接口 */
export class RealWechatProvider implements WechatProvider {
  readonly driver = 'real' as const;
  private readonly config: AppConfig;
  private readonly logger: Logger;

  constructor(config: AppConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
  }

  async exchangeCode(input: { code: string; platform: LoginPlatform }): Promise<WechatSession> {
    const code = input.code.trim();
    if (code === '') throw wechatCodeInvalid('code 不能为空');

    const url = new URL('/sns/jscode2session', this.config.wechat.apiBaseUrl);
    url.searchParams.set('appid', this.config.wechat.appId);
    url.searchParams.set('secret', this.config.wechat.appSecret);
    url.searchParams.set('js_code', code);
    url.searchParams.set('grant_type', 'authorization_code');

    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(this.config.wechat.timeoutMs) });
    } catch (error) {
      this.logger.error('wechat_unavailable', { cause: (error as Error).name });
      throw new AppError('WECHAT_UNAVAILABLE', '微信服务暂时不可用，请稍后重试', {
        status: 503,
        code: 'WECHAT_UNAVAILABLE',
      });
    }

    if (!response.ok) {
      this.logger.error('wechat_http_error', { status: response.status });
      throw new AppError('WECHAT_UNAVAILABLE', '微信服务暂时不可用，请稍后重试', {
        status: 503,
        code: 'WECHAT_UNAVAILABLE',
      });
    }

    let payload: JsCode2SessionResponse;
    try {
      payload = (await response.json()) as JsCode2SessionResponse;
    } catch {
      throw new AppError('WECHAT_UNAVAILABLE', '微信服务返回异常，请稍后重试', {
        status: 503,
        code: 'WECHAT_UNAVAILABLE',
      });
    }

    const errcode = Number(payload.errcode ?? 0);
    if (errcode !== 0) {
      // errcode 可公开排障；errmsg 与 secret 不返回给客户端
      if (errcode === -1) {
        this.logger.warn('wechat_system_busy');
        throw new AppError('WECHAT_UNAVAILABLE', '微信服务繁忙，请稍后重试', {
          status: 503,
          code: 'WECHAT_UNAVAILABLE',
        });
      }
      this.logger.warn('wechat_code_rejected', { errcode });
      throw wechatCodeInvalid('登录凭证已失效，请重新发起微信授权', { errcode });
    }

    const openId = typeof payload.openid === 'string' ? payload.openid : '';
    if (!openId) {
      this.logger.error('wechat_openid_missing', { errcode });
      throw new AppError('WECHAT_UNAVAILABLE', '微信未返回用户标识，请稍后重试', {
        status: 503,
        code: 'WECHAT_UNAVAILABLE',
      });
    }

    return {
      openId,
      unionId: typeof payload.unionid === 'string' && payload.unionid !== '' ? payload.unionid : null,
      sessionKey: typeof payload.session_key === 'string' && payload.session_key !== '' ? payload.session_key : null,
    };
  }
}

function wechatCodeInvalid(message: string, details?: unknown): AppError {
  return new AppError('WECHAT_CODE_INVALID', message, {
    status: 401,
    code: 'WECHAT_CODE_INVALID',
    details,
  });
}

export function createWechatProvider(config: AppConfig, logger: Logger): WechatProvider {
  return config.wechat.driver === 'mock'
    ? new MockWechatProvider(config.wechat.mockFixedOpenId)
    : new RealWechatProvider(config, logger);
}

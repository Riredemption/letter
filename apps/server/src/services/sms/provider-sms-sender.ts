import type { AppConfig } from '../../config/index.ts';
import { AppError } from '../../errors/app-error.ts';
import type { Logger } from '../../utils/logger.ts';
import type { SendVerificationCodeInput, SmsSender } from './sms-sender.ts';

/**
 * 真实短信供应商接入位（当前未实现，按需求只留位置）。
 *
 * 接入步骤：
 * 1. 在 send() 里调用供应商 HTTP 接口（阿里云/腾讯云/华为云等），使用 config.sms.provider.endpoint / token；
 * 2. 使用 config.sms.provider.signName / templateId 组装模板参数，模板正文形如「验证码 {code}，{minutes} 分钟内有效」；
 * 3. 错误统一转换为 AppError('SMS_UNAVAILABLE', ...)，不要把供应商原始报文（可能含手机号）写进日志；
 * 4. 失败重试与告警在这里做，AuthService 不感知供应商差异。
 */
export class ProviderSmsSender implements SmsSender {
  readonly driver = 'provider' as const;
  private readonly config: AppConfig;
  private readonly logger: Logger;

  constructor(config: AppConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
  }

  async send(input: SendVerificationCodeInput): Promise<void> {
    this.logger.warn('sms_provider_not_implemented', {
      endpointConfigured: Boolean(this.config.sms.provider.endpoint),
      templateConfigured: Boolean(this.config.sms.provider.templateId),
      expiresInSeconds: input.expiresInSeconds,
    });
    throw new AppError('SMS_UNAVAILABLE', '短信服务尚未接入，请联系管理员', {
      status: 503,
      code: 'SMS_UNAVAILABLE',
    });
  }
}

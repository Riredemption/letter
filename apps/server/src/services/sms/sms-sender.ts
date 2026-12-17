import type { AppConfig } from '../../config/index.ts';
import type { Logger } from '../../utils/logger.ts';
import { DevSmsSender } from './dev-sms-sender.ts';
import { ProviderSmsSender } from './provider-sms-sender.ts';

export interface SendVerificationCodeInput {
  /** 明文手机号，只在适配器内部使用，不得写入日志 */
  phone: string;
  code: string;
  expiresInSeconds: number;
}

/**
 * 短信适配器契约。
 * 更换供应商只需实现本接口，并在 createSmsSender 注册。
 */
export interface SmsSender {
  readonly driver: 'dev' | 'provider';
  send(input: SendVerificationCodeInput): Promise<void>;
}

export function createSmsSender(config: AppConfig, logger: Logger): SmsSender {
  if (config.sms.driver === 'dev') return new DevSmsSender(logger);
  return new ProviderSmsSender(config, logger);
}

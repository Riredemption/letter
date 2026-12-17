import { maskPhone } from '../../domain/phone.ts';
import type { Logger } from '../../utils/logger.ts';
import type { SendVerificationCodeInput, SmsSender } from './sms-sender.ts';

/**
 * 开发用适配器：不真正发送，只把验证码打到日志（手机号仍做掩码）。
 * 生产环境由配置校验禁止启用（NODE_ENV=production 时 SMS_DRIVER=dev 会启动失败）。
 */
export class DevSmsSender implements SmsSender {
  readonly driver = 'dev' as const;
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  async send(input: SendVerificationCodeInput): Promise<void> {
    this.logger.warn('sms_dev_code', {
      phoneMasked: maskPhone(input.phone),
      verificationCode: input.code,
      expiresInSeconds: input.expiresInSeconds,
      hint: '仅开发环境；生产请配置 SMS_DRIVER=provider',
    });
  }
}

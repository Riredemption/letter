import { AppError } from '../errors/app-error.ts';

/** 中国大陆手机号：1 开头，第二位 3–9，共 11 位 */
const PHONE_PATTERN = /^1[3-9]\d{9}$/;
const CODE_PATTERN = /^\d{6}$/;

/** 归一化手机号：去掉空格/横线/国际区号后校验，入库前必须经过本函数 */
export function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw AppError.badRequest('VALIDATION_FAILED', '手机号需为字符串', { field: 'phone' });
  }
  const digits = raw.replace(/[\s-]/g, '').replace(/^\+?86/, '');
  if (!PHONE_PATTERN.test(digits)) {
    throw AppError.badRequest('VALIDATION_FAILED', '手机号格式不正确', { field: 'phone' });
  }
  return digits;
}

export function normalizeVerificationCode(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : typeof raw === 'number' ? String(raw) : '';
  if (!CODE_PATTERN.test(value)) {
    throw AppError.badRequest('VALIDATION_FAILED', '验证码需为 6 位数字', { field: 'code' });
  }
  return value;
}

export function maskPhone(phone: string): string {
  if (phone.length < 7) return '****';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

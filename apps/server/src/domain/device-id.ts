import { AppError } from '../errors/app-error.ts';

/** 匿名设备标识：前端首启生成一次（建议 UUID/随机串），之后作为存档主键 */
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function parseDeviceId(raw: unknown): string {
  if (typeof raw !== 'string' || !DEVICE_ID_PATTERN.test(raw.trim())) {
    throw AppError.badRequest('VALIDATION_FAILED', 'deviceId 不合法：需 8–64 位，仅允许 A-Z a-z 0-9 _ -', {
      field: 'deviceId',
    });
  }
  return raw.trim();
}

/**
 * 设备标识来源优先级：X-Device-Id 请求头 > deviceId 查询参数 > 请求体 deviceId。
 * 小程序与 H5 都可统一走请求头，便于网关层后续改写。
 */
export function resolveDeviceId(input: {
  header?: string | string[] | undefined;
  query?: string | null;
  body?: unknown;
}): string {
  const header = Array.isArray(input.header) ? input.header[0] : input.header;
  const candidates = [header, input.query ?? undefined, input.body];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return parseDeviceId(candidate);
  }
  throw AppError.badRequest('VALIDATION_FAILED', '缺少设备标识：请通过 X-Device-Id 请求头或 deviceId 参数传入');
}

import type { IncomingMessage } from 'node:http';
import { AppError } from '../errors/app-error.ts';

/**
 * 读取并解析 JSON 请求体。
 * 只接受 application/json（含 +json 后缀），并硬性限制体积，避免内存被撑爆。
 */
export async function readJsonBody(req: IncomingMessage, limitBytes: number): Promise<unknown> {
  const contentType = req.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/(?:[\w.+-]+\+)?json\b/i.test(contentType)) {
    throw new AppError('UNSUPPORTED_MEDIA_TYPE', '请求体需为 application/json', {
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
  }

  const declaredLength = Number(req.headers['content-length'] ?? Number.NaN);
  if (Number.isFinite(declaredLength) && declaredLength > limitBytes) {
    throw new AppError('PAYLOAD_TOO_LARGE', `请求体超过上限 ${limitBytes} 字节`, {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  const chunks: Buffer[] = [];
  let size = 0;
  let exceeded = false;

  await new Promise<void>((resolve, reject) => {
    req.on('data', (chunk: Buffer) => {
      if (exceeded) return;
      size += chunk.length;
      if (size > limitBytes) {
        exceeded = true;
        chunks.length = 0;
        req.resume(); // 丢弃剩余数据，避免连接卡死
        reject(
          new AppError('PAYLOAD_TOO_LARGE', `请求体超过上限 ${limitBytes} 字节`, {
            status: 413,
            code: 'PAYLOAD_TOO_LARGE',
          }),
        );
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', resolve);
    req.on('error', reject);
  });

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (raw === '') throw AppError.badRequest('INVALID_JSON', '请求体不能为空');

  try {
    return JSON.parse(raw);
  } catch {
    throw AppError.badRequest('INVALID_JSON', '请求体不是合法 JSON');
  }
}

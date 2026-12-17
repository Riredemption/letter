import type { IncomingMessage } from 'node:http';
import { AppError } from '../errors/app-error.ts';
import { readJsonBody } from './body.ts';

/** 读取并确保请求体是 JSON 对象（数组/null 一律拒绝） */
export async function readJsonObject(req: IncomingMessage, limitBytes: number): Promise<Record<string, unknown>> {
  const raw = await readJsonBody(req, limitBytes);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw AppError.badRequest('VALIDATION_FAILED', '请求体需为 JSON 对象');
  }
  return raw as Record<string, unknown>;
}

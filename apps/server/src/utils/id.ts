import { randomUUID } from 'node:crypto';

export function randomRequestId(): string {
  return randomUUID().replace(/-/g, '').slice(0, 16);
}

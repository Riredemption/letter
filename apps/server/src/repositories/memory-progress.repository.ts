import { AppError } from '../errors/app-error.ts';
import type { ProgressRecord, ProgressRepository, SaveProgressInput } from './progress.repository.ts';

/** 进程内实现：无持久化，适合本地联调与单元测试 */
export class MemoryProgressRepository implements ProgressRepository {
  readonly driver = 'memory' as const;
  private readonly records: Map<string, ProgressRecord>;

  constructor() {
    this.records = new Map();
  }

  async get(deviceId: string): Promise<ProgressRecord | null> {
    const record = this.records.get(deviceId);
    return record ? structuredClone(record) : null;
  }

  async save(input: SaveProgressInput): Promise<ProgressRecord> {
    const existing = this.records.get(input.deviceId);
    const now = new Date().toISOString();

    if (input.baseRevision !== undefined) {
      const currentRevision = existing?.revision ?? 0;
      if (currentRevision !== input.baseRevision) {
        throw new AppError('PROGRESS_CONFLICT', '进度已被其它端更新，请先拉取最新进度', {
          status: 409,
          code: 'PROGRESS_CONFLICT',
          details: { currentRevision },
        });
      }
    }

    const record: ProgressRecord = {
      deviceId: input.deviceId,
      revision: (existing?.revision ?? 0) + 1,
      state: structuredClone(input.state),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.records.set(input.deviceId, record);
    return structuredClone(record);
  }

  async close(): Promise<void> {
    this.records.clear();
  }
}

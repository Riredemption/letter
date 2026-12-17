import { AppError } from '../../errors/app-error.ts';
import type {
  ProgressOwner,
  ProgressRecord,
  ProgressRepository,
  SaveProgressInput,
} from '../progress.repository.ts';

function keyOf(owner: ProgressOwner): string {
  return `${owner.kind}:${owner.id}`;
}

/** 进程内实现：无持久化，适合本地联调与单元测试 */
export class MemoryProgressRepository implements ProgressRepository {
  private readonly records = new Map<string, ProgressRecord>();

  async get(owner: ProgressOwner): Promise<ProgressRecord | null> {
    const record = this.records.get(keyOf(owner));
    return record ? structuredClone(record) : null;
  }

  async save(input: SaveProgressInput): Promise<ProgressRecord> {
    const key = keyOf(input.owner);
    const existing = this.records.get(key);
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
      ownerKind: input.owner.kind,
      ownerId: input.owner.id,
      revision: (existing?.revision ?? 0) + 1,
      state: structuredClone(input.state),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      mergedUserId: existing?.mergedUserId ?? null,
    };
    this.records.set(key, record);
    return structuredClone(record);
  }

  async deleteByUserId(userId: string): Promise<void> {
    this.records.delete(keyOf({ kind: 'user', id: userId }));
    for (const [key, record] of this.records) {
      if (record.ownerKind === 'device' && record.mergedUserId === userId) this.records.delete(key);
    }
  }

  async deleteByDeviceId(deviceId: string): Promise<void> {
    this.records.delete(keyOf({ kind: 'device', id: deviceId }));
  }

  async markDeviceMerged(deviceId: string, userId: string, at: string): Promise<void> {
    const key = keyOf({ kind: 'device', id: deviceId });
    const record = this.records.get(key);
    if (record) this.records.set(key, { ...record, mergedUserId: userId, updatedAt: at });
  }

  async deleteDevicesUpdatedBefore(beforeIso: string): Promise<number> {
    let removed = 0;
    for (const [key, record] of this.records) {
      if (record.ownerKind === 'device' && record.updatedAt < beforeIso) {
        this.records.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
}

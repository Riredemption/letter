import { AppError } from '../errors/app-error.ts';
import type { ProgressState } from '../domain/progress.ts';
import { mergeProgressStates, parseProgressState } from '../domain/progress.ts';
import type { ProgressOwner, ProgressRepository } from '../repositories/progress.repository.ts';
import type { ContentService } from './content.service.ts';

export interface ProgressView {
  owner: 'user' | 'device';
  ownerId: string;
  /** 0 表示尚未存档 */
  revision: number;
  state: ProgressState | null;
  updatedAt: string | null;
}

export interface WriteProgressInput {
  owner: ProgressOwner;
  state: unknown;
  baseRevision?: unknown;
}

export interface MergeResult {
  merged: boolean;
  revision: number;
  updatedAt: string | null;
  reason?: 'no-device-progress' | 'already-merged';
}

export class ProgressService {
  private readonly repository: ProgressRepository;
  private readonly content: ContentService;

  constructor(repository: ProgressRepository, content: ContentService) {
    this.repository = repository;
    this.content = content;
  }

  async read(owner: ProgressOwner): Promise<ProgressView> {
    const record = await this.repository.get(owner);
    if (!record) return { owner: owner.kind, ownerId: owner.id, revision: 0, state: null, updatedAt: null };
    return {
      owner: record.ownerKind,
      ownerId: record.ownerId,
      revision: record.revision,
      state: record.state,
      updatedAt: record.updatedAt,
    };
  }

  async write(input: WriteProgressInput): Promise<ProgressView> {
    const chapterIds = await this.content.chapterIds();
    const state = parseProgressState(input.state, chapterIds);
    const baseRevision = this.parseBaseRevision(input.baseRevision);

    const record = await this.repository.save({
      owner: input.owner,
      state,
      ...(baseRevision === undefined ? {} : { baseRevision }),
    });

    return {
      owner: record.ownerKind,
      ownerId: record.ownerId,
      revision: record.revision,
      state: record.state,
      updatedAt: record.updatedAt,
    };
  }

  /**
   * 登录后把匿名设备进度合并进账号进度：
   * 账号进度不存在时直接接管设备进度；两份都存在时按「更靠后章节优先」合并。
   */
  async mergeDeviceIntoUser(userId: string, deviceId: string): Promise<MergeResult> {
    const device = await this.repository.get({ kind: 'device', id: deviceId });
    if (!device) return { merged: false, revision: 0, updatedAt: null, reason: 'no-device-progress' };
    if (device.mergedUserId !== null) {
      return { merged: false, revision: device.revision, updatedAt: device.updatedAt, reason: 'already-merged' };
    }

    const user = await this.repository.get({ kind: 'user', id: userId });
    const mergedState =
      mergeProgressStates(user?.state ?? null, user?.updatedAt ?? null, device.state, device.updatedAt) ??
      device.state;

    let record;
    try {
      record = await this.repository.save({
        owner: { kind: 'user', id: userId },
        state: mergedState,
        baseRevision: user?.revision ?? 0,
      });
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'PROGRESS_CONFLICT') throw error;
      // 并发写入：放弃乐观锁，直接以合并结果覆盖一次
      record = await this.repository.save({ owner: { kind: 'user', id: userId }, state: mergedState });
    }

    await this.repository.markDeviceMerged(deviceId, userId, new Date().toISOString());
    return { merged: true, revision: record.revision, updatedAt: record.updatedAt };
  }

  async deleteDevice(deviceId: string): Promise<void> {
    await this.repository.deleteByDeviceId(deviceId);
  }

  /** 注销账号：删除账号进度与已合并到该账号的设备进度 */
  async deleteByUserId(userId: string): Promise<void> {
    await this.repository.deleteByUserId(userId);
  }

  private parseBaseRevision(raw: unknown): number | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
      throw AppError.badRequest('VALIDATION_FAILED', 'baseRevision 需为非负整数', { field: 'baseRevision' });
    }
    return raw;
  }
}

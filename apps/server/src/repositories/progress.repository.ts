import type { ProgressState } from '../domain/progress.ts';

export type ProgressOwner =
  | { kind: 'user'; id: string }
  | { kind: 'device'; id: string };

export interface ProgressRecord {
  ownerKind: 'user' | 'device';
  ownerId: string;
  /** 每次成功写入 +1，用于双端并发写入的乐观锁 */
  revision: number;
  state: ProgressState;
  createdAt: string;
  updatedAt: string;
  /** 设备进度合并到账号后记录 userId；账号进度为 null */
  mergedUserId: string | null;
}

export interface SaveProgressInput {
  owner: ProgressOwner;
  state: ProgressState;
  /**
   * undefined：无条件覆盖；
   * 0：要求记录不存在（首次创建）；
   * n：要求当前 revision 为 n，否则抛 PROGRESS_CONFLICT。
   */
  baseRevision?: number;
}

/**
 * 数据访问层契约：账号进度与匿名设备进度共用。
 * 更换 Postgres/MySQL 时新增一个实现并在 repositories/index.ts 注册即可。
 */
export interface ProgressRepository {
  get(owner: ProgressOwner): Promise<ProgressRecord | null>;
  save(input: SaveProgressInput): Promise<ProgressRecord>;
  /** 注销账号时删除账号进度与已合并到该账号的设备进度 */
  deleteByUserId(userId: string): Promise<void>;
  deleteByDeviceId(deviceId: string): Promise<void>;
  markDeviceMerged(deviceId: string, userId: string, at: string): Promise<void>;
  /** 清理长期未更新的匿名进度 */
  deleteDevicesUpdatedBefore(beforeIso: string): Promise<number>;
}

import type { ProgressState } from '../domain/progress.ts';

export interface ProgressRecord {
  userId: string;
  /** 每次成功写入 +1，用于双端并发写入的乐观锁 */
  revision: number;
  state: ProgressState;
  createdAt: string;
  updatedAt: string;
}

export interface SaveProgressInput {
  userId: string;
  state: ProgressState;
  /**
   * undefined：无条件覆盖；
   * 0：要求记录不存在（首次创建）；
   * n：要求当前 revision 为 n，否则抛 PROGRESS_CONFLICT。
   */
  baseRevision?: number;
}

/**
 * 数据访问层契约。服务层只依赖本接口，
 * 更换 MySQL/Redis/云数据库时新增一个实现并在 repositories/index.ts 注册即可。
 */
export interface ProgressRepository {
  get(userId: string): Promise<ProgressRecord | null>;
  save(input: SaveProgressInput): Promise<ProgressRecord>;
  /** 注销账号时删除该用户全部进度 */
  deleteByUserId(userId: string): Promise<void>;
}

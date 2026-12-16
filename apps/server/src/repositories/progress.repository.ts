import type { AppConfig, StoreDriver } from '../config/index.ts';
import type { ProgressState } from '../domain/progress.ts';
import { MemoryProgressRepository } from './memory-progress.repository.ts';
import { SqliteProgressRepository } from './sqlite-progress.repository.ts';

export interface ProgressRecord {
  deviceId: string;
  /** 每次成功写入 +1，用于双端并发写入的乐观锁 */
  revision: number;
  state: ProgressState;
  createdAt: string;
  updatedAt: string;
}

export interface SaveProgressInput {
  deviceId: string;
  state: ProgressState;
  /**
   * undefined：无条件覆盖；
   * 0：要求记录不存在（首次创建）；
   * n：要求当前 revision 为 n，否则抛 PROGRESS_CONFLICT。
   */
  baseRevision?: number;
}

/**
 * 数据访问层契约。控制器/服务只依赖本接口，
 * 更换 MySQL/Redis/云数据库时新增一个实现并在工厂里注册即可。
 */
export interface ProgressRepository {
  readonly driver: StoreDriver;
  get(deviceId: string): Promise<ProgressRecord | null>;
  save(input: SaveProgressInput): Promise<ProgressRecord>;
  close(): Promise<void>;
}

export async function createProgressRepository(config: AppConfig): Promise<ProgressRepository> {
  if (config.store.driver === 'memory') return new MemoryProgressRepository();
  return SqliteProgressRepository.open(config.store.file);
}

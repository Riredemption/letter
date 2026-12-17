import type { AppConfig } from '../config/index.ts';
import type { GameRepository } from './game.repository.ts';
import { MemoryGameRepository } from './memory/memory-game.repository.ts';
import { MemoryProgressRepository } from './memory/memory-progress.repository.ts';
import { MemoryQuotaRepository } from './memory/memory-quota.repository.ts';
import { MemorySessionRepository } from './memory/memory-session.repository.ts';
import { MemoryUserRepository } from './memory/memory-user.repository.ts';
import { createPostgresStore } from './postgres/postgres-database.ts';
import type { ProgressRepository } from './progress.repository.ts';
import type { QuotaRepository } from './quota.repository.ts';
import type { SessionRepository } from './session.repository.ts';
import { openSqliteDatabase } from './sqlite/sqlite-database.ts';
import { SqliteGameRepository } from './sqlite/sqlite-game.repository.ts';
import { SqliteProgressRepository } from './sqlite/sqlite-progress.repository.ts';
import { SqliteQuotaRepository } from './sqlite/sqlite-quota.repository.ts';
import { SqliteSessionRepository } from './sqlite/sqlite-session.repository.ts';
import { SqliteUserRepository } from './sqlite/sqlite-user.repository.ts';
import type { UserRepository } from './user.repository.ts';

export interface Repositories {
  users: UserRepository;
  sessions: SessionRepository;
  quota: QuotaRepository;
  progress: ProgressRepository;
  games: GameRepository;
  close(): Promise<void>;
}

/**
 * 依赖装配点：服务层只依赖各 repository 接口。
 * memory / sqlite / postgres 三套实现可互换，业务代码无需改动。
 */
export async function createRepositories(config: AppConfig): Promise<Repositories> {
  if (config.store.driver === 'memory') {
    return {
      users: new MemoryUserRepository(),
      sessions: new MemorySessionRepository(),
      quota: new MemoryQuotaRepository(),
      progress: new MemoryProgressRepository(),
      games: new MemoryGameRepository(),
      close: async () => {},
    };
  }

  if (config.store.driver === 'postgres') {
    return createPostgresStore(config);
  }

  const db = await openSqliteDatabase(config.store.file);
  return {
    users: new SqliteUserRepository(db),
    sessions: new SqliteSessionRepository(db),
    quota: new SqliteQuotaRepository(db),
    progress: new SqliteProgressRepository(db),
    games: new SqliteGameRepository(db),
    close: async () => {
      db.close();
    },
  };
}

import type { AppConfig } from '../config/index.ts';
import { MemoryProgressRepository } from './memory/memory-progress.repository.ts';
import { MemoryQuotaRepository } from './memory/memory-quota.repository.ts';
import { MemorySessionRepository } from './memory/memory-session.repository.ts';
import { MemoryUserRepository } from './memory/memory-user.repository.ts';
import { MemoryVerificationCodeRepository } from './memory/memory-verification-code.repository.ts';
import type { ProgressRepository } from './progress.repository.ts';
import type { QuotaRepository } from './quota.repository.ts';
import type { SessionRepository } from './session.repository.ts';
import { openSqliteDatabase } from './sqlite/sqlite-database.ts';
import { SqliteProgressRepository } from './sqlite/sqlite-progress.repository.ts';
import { SqliteQuotaRepository } from './sqlite/sqlite-quota.repository.ts';
import { SqliteSessionRepository } from './sqlite/sqlite-session.repository.ts';
import { SqliteUserRepository } from './sqlite/sqlite-user.repository.ts';
import { SqliteVerificationCodeRepository } from './sqlite/sqlite-verification-code.repository.ts';
import type { UserRepository } from './user.repository.ts';
import type { VerificationCodeRepository } from './verification-code.repository.ts';

export interface Repositories {
  users: UserRepository;
  codes: VerificationCodeRepository;
  sessions: SessionRepository;
  quota: QuotaRepository;
  progress: ProgressRepository;
  close(): Promise<void>;
}

/**
 * 依赖装配点：服务层只依赖各 repository 接口。
 * 接入 Postgres/MySQL 时在此新增分支，业务代码无需改动。
 */
export async function createRepositories(config: AppConfig): Promise<Repositories> {
  if (config.store.driver === 'memory') {
    return {
      users: new MemoryUserRepository(),
      codes: new MemoryVerificationCodeRepository(),
      sessions: new MemorySessionRepository(),
      quota: new MemoryQuotaRepository(),
      progress: new MemoryProgressRepository(),
      close: async () => {},
    };
  }

  const db = await openSqliteDatabase(config.store.file);
  return {
    users: new SqliteUserRepository(db),
    codes: new SqliteVerificationCodeRepository(db),
    sessions: new SqliteSessionRepository(db),
    quota: new SqliteQuotaRepository(db),
    progress: new SqliteProgressRepository(db),
    close: async () => {
      db.close();
    },
  };
}

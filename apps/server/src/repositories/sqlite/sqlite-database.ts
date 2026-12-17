import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * 表结构（v1）。SQLite 只做本地/单实例；Postgres / MySQL 的等价 DDL 与迁移方式见 README。
 */
const DDL_V1 = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  phone_hash    TEXT NOT NULL UNIQUE,
  phone_enc     TEXT NOT NULL,
  nickname      TEXT,
  role          TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  created_at    TEXT NOT NULL,
  last_login_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at);

CREATE TABLE IF NOT EXISTS verification_codes (
  id           TEXT PRIMARY KEY,
  phone_hash   TEXT NOT NULL,
  code_hash    TEXT NOT NULL,
  ip_hash      TEXT,
  attempts     INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL,
  expires_at   TEXT NOT NULL,
  consumed_at  TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_codes_phone_created ON verification_codes (phone_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_codes_ip_created ON verification_codes (ip_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS daily_quota (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, quota_date)
);

CREATE TABLE IF NOT EXISTS progress (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision   INTEGER NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

const SCHEMA_VERSION = 1;

function readUserVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  return Number(row?.user_version ?? 0);
}

/**
 * 迁移：
 * v0.1 的 progress 以 device_id 为主键，直接建新表会冲突，
 * 因此先重命名为 progress_legacy_anonymous 保留旧数据，再按 v1 建表。
 */
function migrate(db: DatabaseSync): void {
  if (readUserVersion(db) >= SCHEMA_VERSION) return;

  const legacyProgress = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'progress'")
    .get();
  if (legacyProgress) {
    const columns = db.prepare('PRAGMA table_info(progress)').all() as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'device_id')) {
      db.exec('ALTER TABLE progress RENAME TO progress_legacy_anonymous;');
    }
  }

  db.exec(DDL_V1);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
}

export async function openSqliteDatabase(file: string): Promise<DatabaseSync> {
  await mkdir(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * 表结构（v2）：微信账号、双令牌会话、账号/设备进度、每日额度、AI 对局。
 * SQLite 只做本地/单实例；Postgres 的等价 DDL 与迁移方式见 README。
 */
const DDL_V2 = `
CREATE TABLE IF NOT EXISTS users (
  id                      TEXT PRIMARY KEY,
  openid_hash             TEXT NOT NULL UNIQUE,
  openid_enc              TEXT NOT NULL,
  unionid_hash            TEXT UNIQUE,
  unionid_enc             TEXT,
  nickname                TEXT,
  avatar_url              TEXT,
  role                    TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_deletion', 'banned')),
  created_at              TEXT NOT NULL,
  last_login_at           TEXT,
  deletion_requested_at   TEXT,
  deletion_scheduled_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at);
CREATE INDEX IF NOT EXISTS idx_users_deletion ON users (status, deletion_scheduled_at);

CREATE TABLE IF NOT EXISTS sessions (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_hash          TEXT NOT NULL UNIQUE,
  refresh_hash         TEXT NOT NULL UNIQUE,
  previous_refresh_hash TEXT,
  family_id            TEXT NOT NULL,
  device_id            TEXT NOT NULL,
  device_name          TEXT,
  platform             TEXT NOT NULL CHECK (platform IN ('miniapp', 'h5')),
  created_at           TEXT NOT NULL,
  last_used_at         TEXT NOT NULL,
  access_expires_at    TEXT NOT NULL,
  refresh_expires_at   TEXT NOT NULL,
  rotated_at           TEXT,
  revoked_at           TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_sessions_family ON sessions (family_id);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_exp ON sessions (refresh_expires_at);

CREATE TABLE IF NOT EXISTS daily_quota (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, quota_date)
);
CREATE INDEX IF NOT EXISTS idx_daily_quota_date ON daily_quota (quota_date);

CREATE TABLE IF NOT EXISTS progress (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision   INTEGER NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_progress (
  device_id      TEXT PRIMARY KEY,
  revision       INTEGER NOT NULL DEFAULT 1,
  state_json     TEXT NOT NULL,
  merged_user_id TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_progress_updated ON device_progress (updated_at);
CREATE INDEX IF NOT EXISTS idx_device_progress_merged ON device_progress (merged_user_id);

CREATE TABLE IF NOT EXISTS games (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  theme             TEXT NOT NULL,
  style             TEXT NOT NULL,
  title             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  script_json       TEXT NOT NULL,
  ask_count         INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  finished_at       TEXT,
  expires_at        TEXT NOT NULL,
  accusation_json   TEXT,
  review_json       TEXT
);
CREATE INDEX IF NOT EXISTS idx_games_user_created ON games (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_expires ON games (expires_at);

CREATE TABLE IF NOT EXISTS game_messages (
  id         TEXT PRIMARY KEY,
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL,
  act_id     INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_messages_game ON game_messages (game_id, created_at);
`;

const SCHEMA_VERSION = 2;

/** v1 的账号体系基于手机号，无法映射到 openid；改名保留，便于人工排查，不参与运行 */
const LEGACY_TABLES = ['sessions', 'daily_quota', 'progress', 'verification_codes', 'users'];

function readUserVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
  return Number(row?.user_version ?? 0);
}

function tableExists(db: DatabaseSync, name: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name) as { name?: string } | undefined;
  return Boolean(row);
}

function columnExists(db: DatabaseSync, table: string, column: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((item) => item.name === column);
}

function migrate(db: DatabaseSync): void {
  if (readUserVersion(db) >= SCHEMA_VERSION) return;

  db.exec('PRAGMA foreign_keys = OFF;');

  // v0.1 的 progress 以 device_id 为主键，先改名保留
  if (tableExists(db, 'progress') && columnExists(db, 'progress', 'device_id')) {
    if (tableExists(db, 'progress_legacy_anonymous')) db.exec('DROP TABLE progress_legacy_anonymous;');
    db.exec('ALTER TABLE progress RENAME TO progress_legacy_anonymous;');
  }

  // v1 的手机号账号体系整体退场：改名保留旧数据，不参与新逻辑
  const hasLegacyPhoneUsers = tableExists(db, 'users') && columnExists(db, 'users', 'phone_hash');
  if (hasLegacyPhoneUsers) {
    for (const table of LEGACY_TABLES) {
      if (!tableExists(db, table)) continue;
      const legacyName = `${table}_v1_legacy_phone`;
      db.exec(`DROP TABLE IF EXISTS ${legacyName};`);
      db.exec(`ALTER TABLE ${table} RENAME TO ${legacyName};`);
    }
  }

  db.exec(DDL_V2);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  db.exec('PRAGMA foreign_keys = ON;');
}

export async function openSqliteDatabase(file: string): Promise<DatabaseSync> {
  await mkdir(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  // v2 早期版本没有 previous_refresh_hash，就地补列（幂等）
  if (tableExists(db, 'sessions') && !columnExists(db, 'sessions', 'previous_refresh_hash')) {
    db.exec('ALTER TABLE sessions ADD COLUMN previous_refresh_hash TEXT;');
  }
  return db;
}

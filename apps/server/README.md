# letter 后端服务（apps/server）

面向「微信小程序 + H5」双端的服务端：**手机号 + 短信验证码登录**、**角色与管理接口**、**每日免费额度**、**用户进度存取**、**内容下发**。
以 team 仓库 `letter` 的章节/题目/文案模型为原型底子，但本目录是独立项目：不改动 `letter` 既有文件，也不新增仓库根级文件，可整体拷进 monorepo 的 `apps/server`。

## 0. 版本变化（v0.1 → v0.2）

| 变化 | 说明 |
| --- | --- |
| 新增账号体系 | `POST /api/auth/send-code`、`POST /api/auth/verify`、`GET/DELETE /api/me`、`POST /api/auth/logout` |
| 新增角色 | `member` / `admin`；管理员接口强制校验 |
| 新增每日额度 | `GET /api/quota`、`POST /api/quota/consume`，每用户每天 5 局（Asia/Shanghai 自然日） |
| **破坏性变更** | 进度从「匿名 deviceId」改为「登录用户 user_id」，`/api/progress` 与 `/api/quota` 均需 `Authorization: Bearer <token>` |
| 移除配置 | `AUTH_MODE`、`API_TOKEN` 已由账号会话取代 |
| 新增必填密钥 | `AUTH_SECRET`、`PHONE_ENC_KEY`（`npm run gen:secrets` 生成） |

v0.1 的匿名进度表会在首次启动时自动迁移：旧表改名为 `progress_legacy_anonymous` 保留数据，新表按 `user_id` 重建（不会自动归属到账号，如需保留请人工迁移）。

## 1. 技术选型

| 关注点 | 选择 | 理由 |
| --- | --- | --- |
| 运行时 | Node.js ≥ 22.18（验证 22.23.4） | 原生运行 TypeScript，**无构建步骤** |
| HTTP | `node:http` + 手写极简路由 | 接口少，不引入框架；换框架只改 `src/http/` 与 `src/app.ts` |
| 存储 | `node:sqlite`（默认）/ 进程内 Map | 零第三方依赖；SQLite 建表与迁移在代码内版本化 |
| 加密 | `node:crypto`：AES-256-GCM + HMAC-SHA256 + SHA-256 | 手机号可逆加密、可查询哈希、验证码与令牌只存哈希 |
| 依赖 | **运行时零依赖** | 产物不含 `node_modules`，`npm start` 直接可用 |

## 2. 目录结构

```
apps/server
├── .env.example                     环境变量样例（务必先生成两个密钥）
├── .gitignore
├── package.json                     无 dependencies；devDependencies 仅用于 typecheck
├── tsconfig.json                    noEmit，仅类型检查
├── README.md
├── scripts
│   ├── gen-secrets.mjs              生成 AUTH_SECRET / PHONE_ENC_KEY
│   ├── set-role.mjs                 启动脚本方式指定/变更角色
│   └── smoke.mjs                    冒烟测试（进程内启动 + 注入时钟 + 直读 SQLite 校验）
└── src
    ├── main.ts                      进程入口：配置校验、监听、优雅退出
    ├── app.ts                       依赖装配 + 请求主流程（日志 → CORS → 路由 → 鉴权 → 控制器 → 错误出口）
    ├── constants.ts
    ├── config/index.ts              环境变量读取与校验（密钥强度、生产禁用 dev 短信等）
    ├── security/crypto.ts           AES-GCM 手机号加解密、HMAC 哈希、验证码/令牌生成
    ├── http
    │   ├── context.ts               RequestContext（含 principal / clientIp）
    │   ├── router.ts                路由表（404 / 405）
    │   ├── auth.ts                  Bearer token → 会话解析
    │   ├── guards.ts                requireUser / requireAdmin
    │   ├── client-ip.ts             X-Forwarded-For（仅 TRUST_PROXY）
    │   ├── cors.ts                  预检与白名单
    │   ├── body.ts / json.ts        JSON 读取（类型、体积、对象校验）
    │   └── response.ts
    ├── routes                       auth / me / admin / quota / progress / health / content
    ├── controllers                  参数解析与响应组装
    ├── services
    │   ├── auth.service.ts          发码、校验、建号、会话、注销、删号、用户列表
    │   ├── quota.service.ts         每日额度状态与原子扣减
    │   ├── progress.service.ts      进度校验与 revision 乐观锁
    │   ├── content.service.ts       默认内容 / CONTENT_FILE 覆盖 + 校验 + 缓存
    │   └── sms                      SmsSender 接口 + dev 适配器 + provider 占位
    ├── repositories                 数据访问（可替换）
    │   ├── *.repository.ts          4 个接口：user / verification-code / session / quota / progress
    │   ├── sqlite/                  连接、user_version 迁移、各表实现
    │   ├── memory/                  进程内实现（联调/测试）
    │   └── index.ts                 createRepositories 装配点
    ├── domain                       user / phone / session / quota / progress / content 模型与校验
    ├── data/default-content.ts      内置默认内容（对应 letter 的 5 章 + 终章 + 彩蛋）
    ├── errors                       AppError + 统一错误出口
    └── utils                        logger（JSON Lines，密钥字段脱敏）、clock（可注入）、id
```

分层：`routes → controllers → services → repositories`，`domain` 被上层依赖，`http`/`errors` 为横切能力。

## 3. 运行

```bash
cd apps/server
npm run gen:secrets                 # 输出 AUTH_SECRET 与 PHONE_ENC_KEY
cp .env.example .env                # 把上面两行填进 .env
npm start                           # node --env-file-if-exists=.env src/main.ts
npm run dev                         # 带 --watch
```

- 缺密钥会直接启动失败并给出提示（不会用临时密钥加密后写库）。
- 默认监听 `0.0.0.0:3000`，数据落在 `apps/server/data/progress.sqlite`。
- 类型检查（可选，需一次性安装开发依赖）：`npm install && npm run typecheck`。

## 4. 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` 下禁止 `SMS_DRIVER=dev`（除非显式放开） |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | 监听地址与端口 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `DATA_DIR` | `./data` | SQLite 目录 |
| `STORE_DRIVER` | `sqlite` | `sqlite` / `memory` |
| `STORE_FILE` | `<DATA_DIR>/progress.sqlite` | SQLite 文件路径 |
| `CONTENT_FILE` | 空 | JSON 覆盖内置内容 |
| `CORS_ORIGINS` | `*` | `*` 或逗号分隔白名单 |
| `CORS_ALLOW_CREDENTIALS` | `false` | 为 true 时回显具体来源 |
| `CORS_MAX_AGE_SECONDS` | `600` | 预检缓存 |
| `TRUST_PROXY` | `false` | 为 true 才读取 `X-Forwarded-For`（限频用） |
| `AUTH_SECRET` | **必填** | ≥32 字符；手机号/验证码/IP 的 HMAC pepper |
| `PHONE_ENC_KEY` | **必填** | 32 字节（base64 或 64 位 hex）；手机号 AES-256-GCM 密钥 |
| `ALLOW_DEV_SMS_IN_PRODUCTION` | `false` | 生产环境允许 dev 短信（仅内测，验证码会进日志） |
| `SMS_DRIVER` | `dev` | `dev`（打印验证码）/ `provider`（未接入，返回 503） |
| `SMS_PROVIDER_ENDPOINT` / `SMS_PROVIDER_TOKEN` / `SMS_SIGN_NAME` / `SMS_TEMPLATE_ID` | 空 | provider 模式预留配置 |
| `CODE_TTL_SECONDS` | `300` | 验证码有效期 |
| `CODE_MAX_ATTEMPTS` | `5` | 单个验证码最大错误次数 |
| `CODE_SEND_COOLDOWN_SECONDS` | `60` | 同手机号发送冷却 |
| `CODE_MAX_PER_HOUR` | `5` | 同手机号每小时发送上限 |
| `CODE_MAX_PER_IP_PER_HOUR` | `20` | 同 IP 每小时发送上限 |
| `SESSION_TTL_SECONDS` | `2592000` | 会话有效期（30 天），使用中滑动续期 |
| `SESSION_TOUCH_INTERVAL_SECONDS` | `3600` | 续期写入节流 |
| `ADMIN_PHONES` | 空 | 管理员手机号白名单（逗号分隔），登录时自动升为 admin |
| `DAILY_QUOTA_LIMIT` | `5` | 每用户每日免费局数 |
| `ADMIN_UNLIMITED` | `true` | 管理员是否豁免每日额度 |
| `MAX_BODY_BYTES` | `65536` | 请求体上限 |

## 5. 接口

统一成功响应 `{ "data": ... }`；错误响应：

```json
{ "error": { "code": "CODE_INVALID", "message": "验证码不正确", "requestId": "…", "details": { "remainingAttempts": 2 } } }
```

除 `/api/health`、`/api/content`、`/api/auth/send-code`、`/api/auth/verify` 外，所有接口都需要：

```
Authorization: Bearer <token>
```

响应头统一带 `X-Request-Id` 与 `Cache-Control: no-store`。

### 5.1 认证

#### `POST /api/auth/send-code`

```json
{ "phone": "13800000000" }
```

```json
{ "data": { "expiresInSeconds": 300, "resendAfterSeconds": 60, "devCode": "123456" } }
```

- `devCode` 仅在 `SMS_DRIVER=dev` 且非 production 时返回；provider 模式不返回。
- 同一手机号同一时刻只有最新一条验证码有效（发新码会作废旧码）。
- 触发限频返回 `429 RATE_LIMITED`，`details.scope` 为 `cooldown` / `phone_hour` / `ip_hour`，并带 `Retry-After`。

#### `POST /api/auth/verify`

```json
{ "phone": "13800000000", "code": "123456" }
```

```json
{
  "data": {
    "token": "…",
    "expiresAt": "2027-01-16T02:00:00.000Z",
    "isNewUser": true,
    "user": { "id": "…", "nickname": null, "role": "member", "phoneMasked": "138****0000",
              "createdAt": "…", "lastLoginAt": "…" }
  }
}
```

- 首次登录自动建号；`ADMIN_PHONES` 命中的手机号角色为 `admin`。
- 验证码一次性；错误次数达到上限返回 `429 CODE_ATTEMPTS_EXCEEDED`；过期返回 `400 CODE_EXPIRED`。
- 会话为**不透明随机 token**（32 字节），服务端只存 SHA-256。

#### `GET /api/me`

返回当前用户（不含手机号明文，仅 `phoneMasked`）。

#### `DELETE /api/me`

注销账号，删除该用户的进度、额度记录、全部会话、验证码与用户行，返回 `204`。不可恢复。

#### `POST /api/auth/logout`

吊销当前会话，返回 `204`。

### 5.2 每日额度

#### `GET /api/quota`

```json
{ "data": { "limit": 5, "used": 2, "remaining": 3, "resetAt": "2026-12-17T16:00:00.000Z",
            "date": "2026-12-17", "unlimited": false } }
```

#### `POST /api/quota/consume`

开局前调用，原子扣减一次。成功返回同上并额外带 `"consumed": true`。

超限返回 `429 DAILY_LIMIT_REACHED`：

```json
{ "error": { "code": "DAILY_LIMIT_REACHED", "message": "今日免费局数已用完，明天再来", "requestId": "…",
             "details": { "limit": 5, "used": 5, "remaining": 0, "resetAt": "2026-12-17T16:00:00.000Z" } } }
```

- 自然日按 **Asia/Shanghai** 计算（中国无夏令时，固定 +08:00），`resetAt` 为次日 00:00 的 UTC 时间。
- 扣减由一条带条件的 SQL（`ON CONFLICT … WHERE used < limit RETURNING`）完成，并发下不会超过上限。
- `ADMIN_UNLIMITED=true` 时管理员调用不受限（不写用量），响应 `unlimited: true`。

### 5.3 进度

- `GET /api/progress` → `{ userId, revision, state, updatedAt }`，无存档时 `revision: 0, state: null`
- `PUT /api/progress` → `{ baseRevision?, state }`，全量覆盖；`revision` 每次 +1，`baseRevision` 不匹配返回 `409 PROGRESS_CONFLICT`

`state` 结构：`{ chapter, solved[], jigsaw: { size, order } | null, jigsawChapter, muted }`，章节 id 以 `/api/content` 下发为准。

### 5.4 管理与内容

- `GET /api/admin/users?limit=20&offset=0`（仅 admin）：`{ total, limit, offset, items[] }`，手机号仅掩码。
- `GET /api/content`：章节/题目/文案/终章/彩蛋，结构见第 7 节。
- `GET /api/health`：`{ status, service, version, env, uptimeSeconds, store, sms, time }`。

### 5.5 错误码

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | 手机号/验证码/进度/参数不合法，`details` 指出字段 |
| 400 | `INVALID_JSON` | 请求体非法 JSON |
| 400 | `CODE_INVALID` | 验证码错误、已使用或不存在 |
| 400 | `CODE_EXPIRED` | 验证码过期 |
| 401 | `UNAUTHORIZED` | 未登录 / token 无效 / 已注销 / 已登出 |
| 401 | `SESSION_EXPIRED` | 会话过期 |
| 403 | `FORBIDDEN` | 非管理员访问管理接口 |
| 403 | `FORBIDDEN_ORIGIN` | Origin 不在 CORS 白名单 |
| 404 | `NOT_FOUND` / `USER_NOT_FOUND` | 路径或用户不存在 |
| 405 | `METHOD_NOT_ALLOWED` | 方法不支持（带 `Allow`） |
| 409 | `PROGRESS_CONFLICT` | `baseRevision` 与当前 revision 不一致 |
| 413 / 415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` | 请求体限制 |
| 429 | `RATE_LIMITED` | 发码限频（`details.scope`） |
| 429 | `CODE_ATTEMPTS_EXCEEDED` | 验证码错误次数超限 |
| 429 | `DAILY_LIMIT_REACHED` | 当日额度用完（带 `limit/used/remaining/resetAt`） |
| 500 | `CONTENT_INVALID` | 内容配置读取/校验失败 |
| 503 | `SMS_UNAVAILABLE` | provider 短信尚未接入 |
| 500 | `INTERNAL_ERROR` | 未预期异常（堆栈只进日志） |

## 6. 数据模型与加密

### 6.1 表结构

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id`, `phone_hash`(UNIQUE), `phone_enc`, `nickname`, `role`, `created_at`, `last_login_at` | 手机号密文 + HMAC 哈希双写 |
| `verification_codes` | `id`, `phone_hash`, `code_hash`, `ip_hash`, `attempts`, `max_attempts`, `expires_at`, `consumed_at`, `created_at` | 验证码只存哈希 |
| `sessions` | `id`, `user_id`(FK), `token_hash`(UNIQUE), `created_at`, `last_used_at`, `expires_at`, `revoked_at` | 令牌只存 SHA-256 |
| `daily_quota` | `user_id`(FK), `quota_date`, `used`, `created_at`, `updated_at`，主键 `(user_id, quota_date)` | 按自然日计次 |
| `progress` | `user_id`(PK, FK), `revision`, `state_json`, `created_at`, `updated_at` | 一人一份进度 |

SQLite 实际 DDL 见 [sqlite-database.ts](file:///workspace/letter-7t05qc2l/apps/server/src/repositories/sqlite/sqlite-database.ts)。

### 6.2 加密与隐私

| 数据 | 存储方式 | 说明 |
| --- | --- | --- |
| 手机号 | `phone_enc`：AES-256-GCM，格式 `v1.<iv>.<tag>.<cipher>`（base64） | 密钥仅来自 `PHONE_ENC_KEY`，不落库 |
| 手机号查询 | `phone_hash`：`HMAC-SHA256(AUTH_SECRET, "phone:"+号码)` | 唯一索引与查找，不可逆 |
| 验证码 | `code_hash`：`HMAC-SHA256(AUTH_SECRET, "code:"+phoneHash+":"+code)` | 加 pepper，避免 6 位数字被离线穷举 |
| 会话 token | `token_hash`：`SHA-256(token)` | 明文只在登录响应出现一次 |
| 客户端 IP | `ip_hash`：HMAC | 仅用于发码限频 |

- 日志：请求日志只记 `method/path/status/duration/userId`；`logger.ts` 对 `authorization/token/phone/phoneEnc` 等键自动脱敏。
- 报错：`AppError.message` 会返回客户端，代码中不拼接手机号/验证码/令牌。
- 唯一例外是开发模式：`SMS_DRIVER=dev` 会把验证码打印到日志并在响应里返回 `devCode`；`NODE_ENV=production` 时该组合会**直接启动失败**。
- 会话续期：请求间隔超过 `SESSION_TOUCH_INTERVAL_SECONDS` 时，把 `expires_at` 顺延为 `now + SESSION_TTL_SECONDS`（滑动窗口，写入有节流）。没有独立 refresh token，登出/删号即吊销。

## 7. 内容模型

`GET /api/content` 返回：

```ts
interface LetterContent {
  meta: { title; her; me; version; locale };
  intro: { lines[]; startNew; startResume; tipNew; tipResume /* {n} */ };
  copy: { lockWrong[]; quizWrong[]; hintEmpty };
  chapters: Chapter[];   // id 从 1 起、不重复
  finalLetter: string;   // {her} / {me} 占位
  egg: string;
}
type Chapter =
  | { id; name; kind: 'lock';   intro; hints[]; letter; prompt; pin /* 4–8 位数字 */ }
  | { id; name; kind: 'quiz';   intro; hints[]; letter; questions: { q; options[]; answer }[] }
  | { id; name; kind: 'jigsaw'; intro; hints[]; letter; gridSize /* 2–6 */; imageUrl: string | null };
```

与 `letter` 原型 `CONFIG` 的对应：`title/her/me`、`intro.*`、`copy.*`、`chapters[].id/name/kind/intro/hints/letter`、`pin`+`prompt`、`questions[]`、`finalLetter`、`egg` 一一对应；`jigsawImage`（434KB Base64）改为 `gridSize + imageUrl`，默认 `null` 由前端占位，避免私密照片进仓库。

修改内容两种方式：改 `src/data/default-content.ts`，或 `CONTENT_FILE=/path/content.json`（推荐，私密文案不入库）。

## 8. 替换数据层 / 迁移到 Postgres / MySQL

### 8.1 替换方式

5 个接口在 `src/repositories/*.repository.ts`：`UserRepository`、`VerificationCodeRepository`、`SessionRepository`、`QuotaRepository`、`ProgressRepository`。新增实现后在 [repositories/index.ts](file:///workspace/letter-7t05qc2l/apps/server/src/repositories/index.ts) 的 `createRepositories` 里按 `STORE_DRIVER` 分发，业务代码无需改动。

### 8.2 Postgres（建议生产）

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  phone_hash CHAR(64) NOT NULL UNIQUE,
  phone_enc TEXT NOT NULL,
  nickname TEXT,
  role TEXT NOT NULL CHECK (role IN ('member','admin')),
  created_at TIMESTAMPTZ NOT NULL,
  last_login_at TIMESTAMPTZ
);
CREATE INDEX idx_users_created_at ON users (created_at);

CREATE TABLE verification_codes (
  id UUID PRIMARY KEY,
  phone_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  ip_hash CHAR(64),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_codes_phone_created ON verification_codes (phone_hash, created_at DESC);
CREATE INDEX idx_codes_ip_created ON verification_codes (ip_hash, created_at DESC);

CREATE TABLE sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

CREATE TABLE daily_quota (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date DATE NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, quota_date)
);

CREATE TABLE progress (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1,
  state_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
```

额度原子扣减（与 SQLite 语义一致，返回 0 行即超限）：

```sql
INSERT INTO daily_quota (user_id, quota_date, used, created_at, updated_at)
VALUES ($1, $2, 1, now(), now())
ON CONFLICT (user_id, quota_date) DO UPDATE
  SET used = daily_quota.used + 1, updated_at = now()
  WHERE daily_quota.used < $3
RETURNING user_id, quota_date, used;
```

### 8.3 MySQL 8

```sql
CREATE TABLE users (
  id CHAR(36) PRIMARY KEY,
  phone_hash CHAR(64) NOT NULL,
  phone_enc TEXT NOT NULL,
  nickname VARCHAR(64) NULL,
  role ENUM('member','admin') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  last_login_at DATETIME(3) NULL,
  UNIQUE KEY uk_users_phone_hash (phone_hash),
  KEY idx_users_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE verification_codes (
  id CHAR(36) PRIMARY KEY,
  phone_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  ip_hash CHAR(64) NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_codes_phone_created (phone_hash, created_at),
  KEY idx_codes_ip_created (ip_hash, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sessions (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  last_used_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  UNIQUE KEY uk_sessions_token (token_hash),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE daily_quota (
  user_id CHAR(36) NOT NULL,
  quota_date DATE NOT NULL,
  used INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, quota_date),
  CONSTRAINT fk_quota_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE progress (
  user_id CHAR(36) PRIMARY KEY,
  revision INT NOT NULL DEFAULT 1,
  state_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

MySQL 的额度扣减建议用事务显式加锁（推荐，语义最清晰）：

```sql
START TRANSACTION;
INSERT IGNORE INTO daily_quota (user_id, quota_date, used, created_at, updated_at)
VALUES (?, ?, 0, NOW(3), NOW(3));
SELECT used FROM daily_quota WHERE user_id = ? AND quota_date = ? FOR UPDATE;
-- 若 used < limit：UPDATE daily_quota SET used = used + 1, updated_at = NOW(3) WHERE user_id = ? AND quota_date = ?;
COMMIT;
```

### 8.4 迁移策略

- SQLite：`PRAGMA user_version` 顺序迁移（当前 v1），见 `sqlite-database.ts`。新增变更请追加 v2 迁移，**不要**直接改动已发布的 v1 DDL。
- Postgres / MySQL：把上面的 DDL 作为 `001_init` 交给迁移工具（node-pg-migrate、knex、Flyway、Atlas 均可），后续每次结构变更一个版本号。
- 时间统一存 UTC（`TIMESTAMPTZ` / `DATETIME(3)` 存 UTC）；`quota_date` 由应用层按 Asia/Shanghai 算好再写入，DB 只存 `DATE`。
- 迁移数据时：`phone_enc` 与 `phone_hash` 都依赖当前密钥，换密钥需要「解密→用新密钥重加密」并重算哈希，务必先备份。

## 9. 短信服务接入

- 适配器接口：`src/services/sms/sms-sender.ts`（`SmsSender.send({ phone, code, expiresInSeconds })`）。
- 默认 `dev`：不发送，把验证码打到日志（手机号做掩码），并在响应返回 `devCode` 方便联调。
- `provider`：`src/services/sms/provider-sms-sender.ts` 是**接入位置**，当前 `send()` 直接抛 `503 SMS_UNAVAILABLE`，不会假装发送成功。
- 接入时使用 `SMS_PROVIDER_ENDPOINT` / `SMS_PROVIDER_TOKEN` / `SMS_SIGN_NAME` / `SMS_TEMPLATE_ID`；模板正文形如「验证码 {code}，{minutes} 分钟内有效」。
- 供应商返回的报文可能含手机号，禁止原样写日志；错误统一转成 `AppError('SMS_UNAVAILABLE', ...)`。

## 10. 角色与管理员

- 方式一（环境变量）：`ADMIN_PHONES=13800000000,13900000000`，该手机号登录时自动把角色同步为 `admin`。
- 方式二（启动脚本）：`npm run set-role -- 13800000000 admin`（需 `.env` 中已有密钥与数据目录；用户需至少登录过一次）。
- 管理接口统一走 `requireAdmin`，非管理员返回 `403 FORBIDDEN`；当前管理接口为 `GET /api/admin/users`。
- 从 `ADMIN_PHONES` 移除不会自动降级，需用 `set-role` 显式改为 `member`。

## 11. 前端接入示例

```ts
// 1) 发送验证码
await fetch(`${BASE}/api/auth/send-code`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone }),
});

// 2) 登录，拿到 token 后存本地（小程序 wx.setStorageSync / H5 localStorage）
const res = await fetch(`${BASE}/api/auth/verify`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone, code }),
});
const { token } = (await res.json()).data;

// 3) 开局前扣额度
const quota = await fetch(`${BASE}/api/quota/consume`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
});

// 4) 读写进度
await fetch(`${BASE}/api/progress`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({ baseRevision, state }),
});
```

小程序把 `fetch` 换成 `wx.request`、`Authorization` 放进 `header` 即可；两者都不带 `Origin`，CORS 不参与。

## 12. 已验证命令与结果

本机 Node v22.23.4 实际执行：

```bash
cd apps/server
npm run gen:secrets          # 输出 AUTH_SECRET / PHONE_ENC_KEY
cp .env.example .env         # 填入密钥后
npm start                    # 启动成功：server_started（store=sqlite, sms=dev）
curl -s http://127.0.0.1:3000/api/health          # 200 version=0.2.0
curl -s -X POST -H 'Content-Type: application/json' \
     -d '{"phone":"13900000010"}' http://127.0.0.1:3000/api/auth/send-code
# → 200，dev 模式返回 devCode，同时日志打印 sms_dev_code（手机号掩码）
# verify → 200 token + user(role=member, phoneMasked=139****0010)
# GET /api/me、GET /api/quota、DELETE /api/me 均按预期
npm run set-role -- 13900000010 admin              # 已更新用户 … 角色为 admin
# 重新 GET /api/admin/users → 200；此前 member 身份访问为 403

npm run typecheck            # tsc --noEmit 通过
npm run smoke                # 21/21 通过
```

`npm run smoke` 覆盖：健康/内容、CORS、发码限频、验证码错误次数上限、首次注册建号、`/api/me` 鉴权与掩码、进度按 user_id 存取、管理员鉴权与 403、验证码一次性、**连续 5 次成功 / 第 6 次 DAILY_LIMIT_REACHED**、**10 并发扣减只成功 5 次**、管理员额度豁免、**跨日重置（注入时钟）**、验证码过期、每小时发送上限、**加密落库（库中无手机号/验证码/令牌明文）**、登出失效、注销删除个人数据、重启后数据仍在、会话过期、配置守卫。

另手工验证：v0.1 旧库启动时 `progress` 自动改名为 `progress_legacy_anonymous` 并保留数据；`set-role` 提升角色后管理接口可访问；`npm start` 日志中手机号明文命中数为 0。

## 13. 已知限制

- **短信未真实接入**：`provider` 模式会返回 503；上线前必须实现 `ProviderSmsSender.send()` 并配置供应商。
- 账号体系只有手机号验证码：无密码、无第三方登录、无验证码图形挑战；注册即登录。
- 会话是不透明 token（非 JWT），校验需要查库；没有 refresh token，只做滑动续期；`logout` 只吊销当前会话，不吊销该用户其它设备。
- 额度以「调用 `POST /api/quota/consume`」为准，服务端不校验对局是否真实发生；管理员豁免不记录用量。
- 管理能力有限：仅用户列表，无封禁/删除他人账号接口。
- 手机号加密密钥不支持在线轮换（需离线重加密）；`AUTH_SECRET` 变更会使所有 `phone_hash` 失效。
- 单实例部署：SQLite 不适合多实例共享写入；多实例请先替换为 Postgres/MySQL 实现。SQLite 的 `node:sqlite` 仍是实验特性。
- 未做全局限流、风控与审计日志；`CORS_ORIGINS` 默认 `*` 仅适合内测，上线请收敛为 H5 实际域名。
- 内置默认内容沿用了 `letter` 的私密文案与密码，仅作示例；正式部署用 `CONTENT_FILE` 指向仓库外文件，`.env`、`data/`、真实照片都不要进公开仓库。

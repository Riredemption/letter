# AI 剧本杀 · 系统技术规格说明书（SSTS）

| 项 | 值 |
| --- | --- |
| 文档版本 | v0.3.1 |
| 对应服务版本 | `@letter/server` 0.3.1 |
| 更新日期 | 2026-12-25 |
| 状态 | 后端 MVP 设计基线（可落地开发） |

> 状态标注：**【已实现】** 代码与冒烟测试均已覆盖；**【待改进】** 代码存在但有明确缺口；**【规划】** 尚未实现的目标设计。与代码冲突处按「目标设计」描述并显式标注。

---

## 1. 范围、读者与术语

### 1.1 产品概述

AI 引导的个性化剧本杀：玩家选择题材与风格，服务端调用大模型生成一份「剧本包」（玩家 + 3 名 NPC + 五幕 + 线索 + 真相），AI 主持人负责开场、旁白、规则引导、NPC 扮演、提示与复盘；红线是**不剧透、不替玩家推理**。

客户端形态：微信小程序 + H5（Taro 4.3.3 + React 18 + TS）。MVP 为单人 + AI 扮演 3 名 NPC，采用「剧本包 + 本地状态机」，轻联网只发生在开局生成剧本与自由提问两处，阅读、搜证、推理离线可玩。

### 1.2 本期范围

| 能力 | 状态 |
| --- | --- |
| 微信授权登录（code2Session）、双令牌会话、3 设备上限 | 【已实现】 |
| 角色 member / admin，管理员白名单与 set-role 脚本 | 【已实现】 |
| 每日 5 局免费额度（Asia/Shanghai 自然日、原子扣减、管理员豁免） | 【已实现】 |
| 题材目录、开局生成剧本、对局读取、自由提问、指认复盘、对局列表（180 天） | 【已实现】 |
| AI 适配器：OpenAI 兼容（DeepSeek 预设 / Qwen / 本地）、mock、结构校验、安全过滤 | 【已实现】 |
| 匿名设备进度、登录合并 | 【已实现】 |
| CORS 生产收紧、Postgres 可选驱动、注销 15 天冷静期 | 【已实现】 |
| 联调修复：全响应 CORS 头、`platform` 兼容 `weapp`、额度 `scope`、敏感词与防剧透扩充 | 【已实现】 |
| 手机号 + 短信验证码登录 | 【已退场】 |
| 好友房（2–4 人） | 【规划】 |
| 订阅消息、支付、实名认证 | 【规划】 |

### 1.3 读者与用法

- 前端（小程序/H5）：第 3、5 章是唯一契约来源，接口字段以第 5 章表格为准。
- 后端：第 4、6、7 章。
- 运维：第 8 章。
- 测试：第 9 章。

### 1.4 术语

| 术语 | 含义 |
| --- | --- |
| 剧本包（ScriptPack） | 一次对局的完整剧本 JSON，含玩家、NPC、幕、线索、真相、主持人配置 |
| truth | 真相：真凶、动机、手法、时间线、关键线索；永不下发给客户端 |
| secret | NPC 的秘密；只用于服务端判定与主持人扮演 |
| 轻联网 | 只有开局与提问需要网络，其余本地可玩 |
| access / refresh | 短效访问令牌 / 长效刷新令牌 |
| 额度日 | Asia/Shanghai 自然日，00:00 重置 |
| 设备标识 | 客户端生成并持久化的 `deviceId`，用于匿名进度与多端区分 |

---

## 2. 总体架构

### 2.1 架构原则

1. **内容在客户端，判定在服务端**：剧本阅读、章节状态机、离线进度都在客户端；真相、NPC 秘密、额度、权限在服务端。
2. **轻联网**：只有 `POST /api/games` 与 `POST /api/games/:id/ask` 是强依赖；断网时其余流程可继续。
3. **可替换**：数据层 memory / sqlite / postgres 三实现同接口；微信与 AI 都是适配器，可切 mock。
4. **隐私优先**：openid/unionid 加密落库，令牌只存哈希，日志脱敏。
5. **失败不白扣**：额度先扣后生成，生成失败自动退款。

### 2.2 逻辑分层

```
客户端（Taro）
   │ HTTPS / JSON
   ▼
HTTP 层（CORS、路由、Body 限制、鉴权入口、统一错误出口）
   ▼
控制器（参数读取、requireUser / requireAdmin、响应包装）
   ▼
服务层（AuthService / GameService / QuotaService / ProgressService / ContentService）
   ▼
AI 适配器           微信适配器
（mock / OpenAI 兼容）（mock / jscode2session）
   ▼
仓储层（User / Session / Quota / Progress / Game）
   ▼
存储（记忆 / SQLite / Postgres）
```

### 2.3 运行时拓扑

```
微信小程序 ─┐
            ├─▶ letter-server（Node 22，零运行时依赖）
H5 浏览器 ──┘        │        │
                     │        └─▶ 微信 jscode2session（仅 real 模式）
                     └─▶ OpenAI 兼容服务（DeepSeek / Qwen / 本地）
                     └─▶ SQLite（默认）/ Postgres（生产）
```

### 2.4 轻联网边界

| 环节 | 是否需要网络 | 说明 |
| --- | --- | --- |
| 开场、题材选择 | 否（题材可缓存） | 题材目录可本地兜底 |
| 开局生成剧本 | 是 | 同步调用 AI，失败退款 |
| 阅读五幕、查看线索 | 否 | 剧本已下发 |
| 自由提问 | 是 | 主持人回答 |
| 指认与复盘 | 是（服务端模板，无 AI） | 返回 truth |
| 进度保存 | 可选 | 本地先写，联网后同步 |

### 2.5 关键数据流

**开局**：客户端 `POST /api/games` → 校验 theme/style → 原子扣额度 → AI 生成 → 结构校验 + 安全过滤 → 落库（不含 truth 下发）→ 返回 `GameDetailView`。任一步失败：退款并返回 4xx/5xx。

**提问**：校验对局归属与状态 → 次数上限 → 落用户消息 → AI（主持人/NPC，带公开剧本 + 客服端不可见的 truth/secret 上下文）→ 输出安全与防剧透过滤 → 落回答 → 返回。

**结束**：校验归属 → `culpritId` 合法性 → 服务端模板生成复盘（含 truth）→ 落库置 `finished` → 返回 review。

**登录**：`code` → code2Session → openid 哈希查询 → 建号/恢复 → 3 设备上限 → 签发双令牌 → 合并设备进度。

### 2.6 代码基线与目标差异

| 项 | 基线 | 目标 | 状态 |
| --- | --- | --- | --- |
| 登录 | 手机号 + 短信 | 微信授权 | 【已实现】 |
| 会话 | 单令牌 | access + refresh 轮换 | 【已实现】 |
| 游戏域 | 无 | 题材/开局/提问/复盘/列表 | 【已实现】 |
| AI | 无 | OpenAI 兼容 + mock + 安全过滤 | 【已实现】 |
| 存储 | SQLite + 内存 | 增加 Postgres | 【已实现】（PG 未实测） |
| 匿名进度 | 仅设备 | 设备 + 账号 + 合并 | 【已实现】 |
| 好友房 | 无 | 结构预留 | 【规划】 |

---

## 3. 客户端设计

### 3.1 技术栈与约束

- Taro 4.3.3 + React 18 + TypeScript；小程序与 H5 共用页面与状态机。
- 竖屏；Canvas 2D 用于拼图；WebAudio 用于音效；不支持时静默降级。
- 页面不得直接持有 truth/secret：服务端不下发。

### 3.2 页面与路由

| 页面 | 职责 | 联网 |
| --- | --- | --- |
| 登录页 | 微信授权、设备号生成、登录后合并进度 | 是 |
| 题材页 | 拉取 `/api/themes`，选题材与风格 | 可缓存 |
| 加载页 | 开局请求、进度提示、失败重试 | 是 |
| 对局页 | 五幕阅读、线索、提问、指认 | 提问时是 |
| 复盘页 | 展示 review、真相、关键线索 | 是（结束请求） |
| 记录页 | `/api/games` 列表与续玩 | 是 |
| 我的页 | 昵称/头像、额度、注销 | 是 |

### 3.3 本地状态机

```
idle → themeSelected → generating → act(1..5) → accusing → finished
                          │                          │
                          └─ 失败 → idle（可重试）    └─ 复盘 → 记录页
```

- `act` 内可离线阅读、查线索、切幕；提问是旁路动作，不改变幕状态。
- 指认提交成功才进入 `finished`；失败保留在 `accusing`。

### 3.4 剧本包模型

客户端只消费公开剧本：`player / npcs(无 secret) / acts / clues / gm`。`truth` 仅在 finish 响应中出现。

### 3.5 离线存储

| 键 | 内容 |
| --- | --- |
| `letter_device_id` | 设备标识，首次启动生成 |
| `letter_auth` | accessToken / refreshToken / 过期时间（建议放安全存储） |
| `letter_progress` | ProgressState（chapter / solved / jigsaw / jigsawChapter / muted） |
| `letter_game_cache` | 最近一局公开剧本，供断网续读 |

冲突策略：本地写入带 `revision`；`PUT /api/progress` 用 `baseRevision` 做乐观锁，409 时先拉取再合并。

### 3.6 登录、多端与同步

1. 启动先读本地令牌；access 过期用 refresh 换新；refresh 失效回登录页。
2. 登录请求带 `deviceId`，服务端自动合并匿名进度（章节更靠后优先）。
3. 同账号最多 3 台设备；被踢设备下一次请求收到 401，需重新登录。
4. 注销：调用 `DELETE /api/me` 后清理本地令牌，提示 15 天内可撤销。

### 3.7 弱网、幂等与降级

- 开局与提问按钮在请求中禁用，避免重复扣额度。
- 开局失败展示错误码：`429` 提示明日再来（可用 `resetAt` 倒计时），`502/503` 提示重试。
- 提问失败不消耗本地幕状态；已扣的提问次数以服务端 `askCount` 为准。

### 3.8 AI 交互约束（客户端侧）

- 提问输入 ≤300 字，前端做长度与空值校验。
- 不展示内部错误详情（requestId 可展示便于排查）。
- 不缓存 truth；复盘页每次从 finish 响应读取。

### 3.9 埋点与隐私

- 埋点不得包含 openid、令牌、完整提问内容。
- 注销后清空本地缓存与埋点用户 ID。

---

## 4. 服务端模块设计

### 4.1 分层与目录【已实现】

```
src/
  http/         路由（含 :id）、CORS、Body、鉴权入口、响应
  controllers/  参数与权限边界
  routes/       路由声明
  services/     业务编排
  domain/       纯类型与校验（script/user/session/progress/quota/content）
  repositories/ 接口 + memory/sqlite/postgres
  security/     加密与哈希
  errors/       业务错误与统一出口
  config/       环境变量与生产守卫
  utils/        clock（可注入）/ id / logger
```

### 4.2 认证模块【已实现】

- `POST /api/auth/wechat`：校验 `code/platform` → code2Session → openid HMAC 查询 → 建号或恢复 → 管理员白名单 → 3 设备会话 → 合并进度 → 返回双令牌。
- mock 模式：`mock:admin` → `mock-admin`；其余按 `mock-<platform>-<sha256(code)[0:16]>`；可配固定 openid。
- 真实模式：`sns/jscode2session`，8s 超时；微信错误只透出 `errcode`。
- 冷静期内登录自动恢复账号（`status` 回 `active`）。
- 封禁账号登录：403。

### 4.3 会话模块【已实现】

| 设计点 | 规则 |
| --- | --- |
| 令牌 | access 2h、refresh 30d，均为 32 字节随机串，库里只存 SHA-256 |
| 轮换 | 每次 refresh 同时换 access 与 refresh（CAS：旧 refresh 哈希必须匹配） |
| 重放检测 | 命中 `previous_refresh_hash` 视为重放，吊销整族（`family_id`） |
| 设备上限 | 登录时同一用户活跃会话 ≥3 则吊销最久未使用的一台（写事务内完成） |
| 登出 | 吊销当前会话，access 立即失效 |
| 校验 | access 过期返回 `SESSION_EXPIRED`；last_used_at 按 `SESSION_TOUCH_INTERVAL_SECONDS` 节流写入 |

### 4.4 额度模块【已实现】

- 数据结构：`daily_quota(user_id, quota_date, used)`，`quota_date` 为 Asia/Shanghai 自然日。
- 扣减：`INSERT ... ON CONFLICT DO UPDATE ... WHERE used < limit RETURNING`，单语句原子；并发不会超过上限。
- 退款：生成失败 `UPDATE used = MAX(used-1,0)`。
- 管理员：`role=admin && ADMIN_UNLIMITED` 时不落记录，`unlimited=true`。
- 跨日：按 `quotaDay(now)` 计算，测试用可注入时钟验证。

### 4.5 内容模块【已实现】

- `GET /api/content` 返回 letter 章节内容；默认内置，`CONTENT_FILE` 可覆盖。
- 内容只读缓存，首次请求解析一次。

### 4.6 进度模块【已实现】

- 归属：登录用 `user_id`；匿名用 `X-Device-Id`。
- 存储：`progress`（账号）与 `device_progress`（设备，含 `merged_user_id`）分表。
- 写入：全量替换 + 可选 `baseRevision` 乐观锁。
- 合并：章节更靠后优先、同章节按 `updatedAt`、`solved` 并集、拼图与静音跟随较新一份。

### 4.7 游戏域模块【已实现】

| 动作 | 规则 |
| --- | --- |
| 题材 | 只允许预设题材与对应风格，防止提示词注入 |
| 开局 | 扣额度 → AI 生成 → 结构校验 → 落库；失败退款 |
| 下发 | 移除 truth 与 NPC secret |
| 提问 | 归属校验 → 状态必须 active → 次数 < `GAME_MAX_ASKS` → 落消息 → AI → 过滤 → 落回答 |
| 结束 | 归属校验 → culpritId 必须属于本局 NPC → 模板复盘（含 truth）→ 置 finished |
| 列表 | 按用户分页，`expires_at > now`，保留 180 天 |
| 清理 | 启动时删除到期对局（消息级联） |

### 4.8 管理模块【已实现】

- `GET /api/admin/users`：分页用户列表，仅 `admin`。
- 角色来源：`ADMIN_OPENIDS` 白名单（登录时提升）或 `npm run set-role -- <openid> admin/basic`。
- 非管理员一律 403，不区分资源是否存在。

### 4.9 AI 编排模块【已实现】

- 接口：`generateScript({theme, style})`、`answer({script, actId, question, history})`。
- 实现：mock（结构稳定）、OpenAI 兼容（DeepSeek / Qwen / 本地 / 自定义）。
- 生成：`response_format=json_object`（local 不强制），JSON 解析失败重试一次；结构校验失败记 issue 后重试；仍失败 → 502。
- 安全：输入敏感词 400；输出敏感词拒绝；防剧透兜底。
- 【待改进】超时/失败的重试预算、并发限流、成本统计、异步化。

### 4.10 横切能力【已实现】

- 请求号：`X-Request-Id`，日志按行 JSON。
- 错误出口：`AppError` 原样返回；未知异常 500 且不泄露堆栈。
- 配置守卫：生产禁止 CORS `*`、mock 微信、mock AI；密钥缺失/占位/长度不足启动失败。
- 时钟注入：`Clock` 用于跨日额度、access 过期、注销冷静期测试。

### 4.11 好友房结构预留【规划】

- 预留 `games.user_id` 之外的参与者关系与「同一剧本多玩家」模型；本期不实现。

---

## 5. 接口规格

### 5.1 通用约定

- 前缀 `/api`；JSON；成功 `{ "data": ... }`；错误 `{ "error": { code, message, requestId, details? } }`。
- 鉴权：`Authorization: Bearer <accessToken>`；匿名进度用 `X-Device-Id`。
- 时间：ISO 8601 UTC；额度日按 Asia/Shanghai。
- 分页：`limit`（默认 20，最大 100）、`offset`（≥0）。

### 5.2 鉴权矩阵

| 接口 | 匿名 | member | admin |
| --- | --- | --- | --- |
| `/api/health`、`/api/content`、`/api/themes` | 允许 | 允许 | 允许 |
| `/api/auth/wechat`、`/api/auth/refresh` | 允许 | 允许 | 允许 |
| `/api/quota` GET | 允许（`scope=guest`） | 允许 | 允许 |
| `/api/quota/consume`、`/api/auth/logout`、`/api/me`、`/api/games*`、`/api/progress/merge` | 401 | 允许 | 允许 |
| `/api/progress` GET/PUT | 需 `X-Device-Id` | 允许 | 允许 |
| `/api/admin/users` | 401 | 403 | 允许 |

### 5.3 认证接口【已实现】

| 方法 | 路径 | 请求 | 成功 | 主要错误 |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/wechat` | `code, platform(miniapp\|h5\|weapp), deviceId?, deviceName?, nickname?, avatarUrl?` | 200 `{tokenType, accessToken, refreshToken, accessExpiresAt, refreshExpiresAt, isNewUser, user, session, progress}` | 400 `VALIDATION_FAILED`；401 `WECHAT_CODE_INVALID`；403 `FORBIDDEN`；503 `WECHAT_UNAVAILABLE` |
| POST | `/api/auth/refresh` | `refreshToken` | 200 同登录令牌 + `user/session` | 401 `SESSION_EXPIRED` |
| POST | `/api/auth/logout` | 无（Bearer） | 204 | 401 |
| GET | `/api/me` | 无（Bearer） | 200 `PublicUser` | 401 |
| DELETE | `/api/me` | 无（Bearer） | 202 `{status, requestedAt, scheduledAt, coolingDays}` | 401/404 |

`PublicUser`：`id, nickname, avatarUrl, role, status, openidMasked, createdAt, lastLoginAt, deletionScheduledAt`。

`platform` 的 `weapp` 是 `miniapp` 的等价别名（归一化后落库），非法值在 `message` 与 `details.allowed` 中列出 `miniapp/h5/weapp`。

### 5.4 额度接口【已实现】

| 方法 | 路径 | 请求 | 成功 |
| --- | --- | --- | --- |
| GET | `/api/quota` | Bearer 可选 | 200 `{scope, limit, used, remaining, resetAt, date, unlimited}`；未登录 `scope=guest` 且 `limit/used/remaining=0` |
| POST | `/api/quota/consume` | — | 200 同上（`consumed=true` 由服务内部返回；接口只返回额度视图） |

超限：`429 DAILY_LIMIT_REACHED`，`details: {limit, used, remaining:0, resetAt}`，带 `Retry-After`。

### 5.5 游戏接口【已实现】

| 方法 | 路径 | 请求 | 成功 |
| --- | --- | --- | --- |
| GET | `/api/themes` | — | 200 `{themes:[{id,name,description,styles}], stylesHint}` |
| POST | `/api/games` | `theme, style` | 201 `GameDetailView` |
| GET | `/api/games` | `limit, offset` | 200 `{total, limit, offset, retentionDays, items:GameSummary[]}` |
| GET | `/api/games/:id` | — | 200 `GameDetailView` |
| POST | `/api/games/:id/ask` | `question, actId?` | 200 `{answer, actId, askCount, remainingAsks}` |
| POST | `/api/games/:id/finish` | `culpritId, reasoning?` | 200 `{review, game}` |

`GameSummary`：`id, theme, style, title, status, askCount, askLimit, createdAt, finishedAt, expiresAt`。
`GameDetailView`：Summary + `updatedAt, script(公开), messages, accusation, review`。

主要错误：400 `VALIDATION_FAILED` / `CONTENT_BLOCKED`；404 `GAME_NOT_FOUND`；409 `GAME_FINISHED`；429 `DAILY_LIMIT_REACHED` / `ASK_LIMIT_REACHED`；502 `SCRIPT_INVALID` / `SCRIPT_GENERATION_FAILED`；503 `AI_UNAVAILABLE`。

### 5.6 进度接口【已实现】

| 方法 | 路径 | 鉴权 | 请求 | 成功 |
| --- | --- | --- | --- | --- |
| GET | `/api/progress` | Bearer 或 `X-Device-Id` | — | 200 `{owner, ownerId, revision, state, updatedAt}` |
| PUT | `/api/progress` | 同上 | `state, baseRevision?` | 200 同上 |
| POST | `/api/progress/merge` | Bearer | `deviceId?` 或 `X-Device-Id` | 200 `{merged, revision, updatedAt, reason?, deviceId}` |

错误：401 `UNAUTHORIZED`（既无令牌也无设备号）；409 `PROGRESS_CONFLICT`。

### 5.7 内容、健康与管理接口【已实现】

| 方法 | 路径 | 鉴权 | 成功 |
| --- | --- | --- | --- |
| GET | `/api/content` | 公开 | 200 letter 章节内容 |
| GET | `/api/health` | 公开 | 200 `{status, service, version, env, uptimeSeconds, store, wechat, ai, time}` |
| GET | `/api/admin/users` | admin | 200 `{total, limit, offset, items:PublicUser[]}` |

### 5.8 错误码

| HTTP | code | 说明 |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | 参数缺失/越界/题材风格不合法 |
| 400 | `INVALID_JSON` | 请求体非法 JSON |
| 400 | `CONTENT_BLOCKED` | 输入或生成内容命中安全词 |
| 401 | `UNAUTHORIZED` | 缺少/无效令牌 |
| 401 | `SESSION_EXPIRED` | access 过期或 refresh 失效 |
| 401 | `WECHAT_CODE_INVALID` | code 无效/已使用 |
| 403 | `FORBIDDEN` | 非管理员/封禁 |
| 403 | `FORBIDDEN_ORIGIN` | CORS 白名单外 |
| 404 | `GAME_NOT_FOUND` / `USER_NOT_FOUND` / `NOT_FOUND` | 资源或路由不存在 |
| 405 | `METHOD_NOT_ALLOWED` | 方法不支持 |
| 409 | `GAME_FINISHED` / `PROGRESS_CONFLICT` | 状态冲突 |
| 413/415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` | Body 约束 |
| 429 | `DAILY_LIMIT_REACHED` / `ASK_LIMIT_REACHED` / `RATE_LIMITED` | 限流 |
| 500 | `INTERNAL_ERROR` | 未预期异常 |
| 502 | `SCRIPT_INVALID` / `SCRIPT_GENERATION_FAILED` | 剧本生成异常 |
| 503 | `AI_UNAVAILABLE` / `WECHAT_UNAVAILABLE` | 外部依赖不可用 |

### 5.9 限频与重试约定

- 额度与提问上限是业务限流；通用 IP 限流【规划】。
- 客户端遇 429 读 `Retry-After` 与 `details.resetAt`；遇 502/503 指数退避重试（开局重试前确认额度已退回）。
- refresh 失败不重试，直接回登录页。

### 5.10 兼容与弃用

- `POST /api/quota/consume` 保留给旧前端，新前端用 `POST /api/games` 扣减，避免重复。
- 手机号/短信相关接口与错误码已删除（0.3.0）。

---

## 6. 数据模型与加密

### 6.1 实体关系

```
users 1 ── n sessions
users 1 ── n daily_quota
users 1 ── 1 progress
users 1 ── n games 1 ── n game_messages
device_progress（匿名，merged_user_id 指向 users.id）
```

### 6.2 表结构

**users**【已实现】

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| id | TEXT | PK | UUID |
| openid_hash | TEXT | UNIQUE NOT NULL | HMAC-SHA256，查询与唯一索引 |
| openid_enc | TEXT | NOT NULL | AES-256-GCM 密文 `v1.iv.tag.data` |
| unionid_hash / unionid_enc | TEXT | UNIQUE / 可空 | 同上 |
| nickname / avatar_url | TEXT | 可空 | 客户端可选上报 |
| role | TEXT | check member/admin | 白名单提升 |
| status | TEXT | active/pending_deletion/banned | 注销冷静期 |
| created_at / last_login_at | TEXT | | ISO |
| deletion_requested_at / deletion_scheduled_at | TEXT | 可空 | 冷静期 |

索引：`openid_hash` 唯一、`unionid_hash` 唯一、`(status, deletion_scheduled_at)`。

**sessions**

| 字段 | 说明 |
| --- | --- |
| id | PK |
| user_id | FK users.id |
| access_hash / refresh_hash | UNIQUE，SHA-256 |
| previous_refresh_hash | 上一次 refresh 哈希，用于重放检测 |
| family_id | 轮换族 |
| device_id / device_name / platform | 多端与审计 |
| created_at / last_used_at | |
| access_expires_at / refresh_expires_at | |
| rotated_at / revoked_at | 轮换与吊销时间 |

索引：access/refresh 唯一、`family_id`、`(user_id, revoked_at)`、`refresh_expires_at`。

**daily_quota**：PK `(user_id, quota_date)`；`used` 非负；索引 `quota_date`。

**progress**：PK `user_id`；`revision` 乐观锁；`state_json`。

**device_progress**：PK `device_id`；`revision`；`merged_user_id`；索引 `updated_at`、`merged_user_id`。

**games**：`id` PK、`user_id` FK、`theme/style/title/status`、`script_json`、`ask_count`、`created_at/updated_at/finished_at/expires_at`、`accusation_json/review_json`；索引 `(user_id, created_at DESC)`、`expires_at`。

**game_messages**：`id` PK、`game_id` FK ON DELETE CASCADE、`role(user/assistant)`、`content`、`act_id`、`created_at`；索引 `(game_id, created_at)`。

### 6.3 加密与密钥

| 数据 | 方式 | 密钥 |
| --- | --- | --- |
| openid / unionid | AES-256-GCM，版本化密文 | `WECHAT_ENC_KEY`（32 字节） |
| openid / unionid 查询 | HMAC-SHA256 | `AUTH_SECRET` |
| access / refresh | SHA-256 哈希 | 无（随机令牌） |
| 日志 | 键名脱敏 | — |

密钥只从环境变量读取，不落库、不写日志；启动时校验长度与占位值。

### 6.4 密钥轮换【待改进】

目标：`WECHAT_ENC_KEY` 支持 `v1/v2` 双版本解密并在登录时惰性重加密；`AUTH_SECRET` 轮换需要双哈希过渡（旧哈希保留查询能力）。当前只支持单版本。

### 6.5 迁移策略【已实现】

- SQLite：`PRAGMA user_version`，v1 手机号表整体改名 `<table>_v1_legacy_phone` 保留；缺失列启动时幂等 `ALTER TABLE`。
- Postgres：启动执行 `CREATE TABLE IF NOT EXISTS`；生产建议迁移工具管理 DDL。
- 回滚：应用回滚不删除新表；数据回滚依赖备份。

### 6.6 数据保留与删除【已实现】

| 数据 | 保留 | 删除方式 |
| --- | --- | --- |
| 对局与消息 | 180 天 | 启动清理 + 读取判定 |
| 注销账号 | 冷静期 15 天 | 到期物理删除 users/progress/quota/games/sessions |
| 会话 | access 2h / refresh 30d | 过期、登出、被踢 |
| 匿名进度 | 长期 | 注销或运维清理 |

---

## 7. 安全与合规

### 7.1 威胁模型与对策

| 威胁 | 对策 |
| --- | --- |
| 令牌泄露 | 短效 access + 轮换 refresh + 重放吊销整族 + 3 设备上限 |
| openid 泄露 | 应用层加密 + HMAC 索引 + 日志脱敏 + 响应只回掩码 |
| 越权读对局 | 所有对局操作校验 userId，统一 404 |
| 刷额度 | 原子扣减 + 每局上限 + 管理员豁免受控 |
| 提示词注入/剧透 | 题材白名单 + system prompt 约束 + 输出过滤 |
| 恶意输入 | Body 限制、类型/长度校验、JSON 结构校验 |
| CORS 滥用 | 白名单；生产禁止 `*`；带凭证不回显 `*` |

### 7.2 频控矩阵

| 维度 | 限制 | 状态 |
| --- | --- | --- |
| 每日开局 | 5 局/用户/自然日 | 【已实现】 |
| 单局提问 | 20 次 | 【已实现】 |
| 设备在线 | 3 台 | 【已实现】 |
| IP / 接口级限流 | 待定 | 【规划】 |
| AI 并发 | 待定 | 【规划】 |

### 7.3 防刷与风控【待改进】

当前依赖额度与设备上限；目标增加：登录频率限制、AI 调用异常检测、同 openid 多设备异常提示、封禁状态运营入口。

### 7.4 脱敏与日志【已实现】

- 日志键名脱敏：authorization、token、openid、unionid、apiKey、secret、session_key。
- 错误 message 不拼接用户标识与供应商报文。
- 只记录 userId、gameId、errcode、HTTP 状态等排障字段。

### 7.5 输入校验与越权防护【已实现】

- `readJsonObject` 限制 Content-Type 与体积；
- `parseScriptPack` 严格校验 AI 输出；
- `parseProgressState` 校验章节与拼图；
- 路由参数 `:id` 解码后使用；未知 id 与越权统一 404。

### 7.6 注销、删除与冷静期【已实现】

`DELETE /api/me`：标记 `pending_deletion` + `deletion_scheduled_at`，吊销全部会话；期内登录自动恢复；到期在登录/启动时物理删除关联数据。

### 7.7 未成年人保护【规划】

- 目标：内容分级 `all/teen/mature`（数据字段已存在）+ 未成年人模式开关 + 单日时长提示。
- 本期仅剧本 `contentRating` 字段与内容安全词过滤。

### 7.8 实名与身份校验【规划】

MVP 不采集手机号与实名信息；如需合规要求，另立方案（不做静默采集）。

### 7.9 内容合规与 AI 安全【已实现】

- 题材/风格白名单；
- 输入输出敏感词过滤：色情、自我伤害、暴力方法与作案手段（炸弹/炸药配方/枪支改装/杀人方法/分尸/投毒方法/制毒等），提问命中返回 `400 CONTENT_BLOCKED`；
- 防剧透：输出出现「凶手是/真凶就是/幕后黑手是/culprit is」等标记且含真凶姓名时，替换为主持人引导语；
- 主持人 prompt 明确不剧透、不替玩家推理；
- 复盘由服务端模板生成，避免模型编造真相。

### 7.10 隐私与公开仓库约束

- 仓库不提交 `.env`、`data/`、真实照片与私密文案；
- letter 原型 `robots.txt` 与 `noindex` 保持不变；
- 本服务是独立目录，不修改仓库根文件。

---

## 8. 部署与运维

### 8.1 环境

- Node.js ≥ 22.18（`node:sqlite`）；无构建步骤。
- 单实例可用 SQLite；多实例必须 Postgres。

### 8.2 环境变量

完整表见 `apps/server/README.md` 第 2 章。生产最小集：

```
NODE_ENV=production
HOST=0.0.0.0
PORT=3000
STORE_DRIVER=postgres
DATABASE_URL=postgres://...
CORS_ORIGINS=https://h5.example.com
AUTH_SECRET=<32+ 随机>
WECHAT_ENC_KEY=<32 字节 base64/hex>
WECHAT_DRIVER=real
WECHAT_APP_ID=...
WECHAT_APP_SECRET=...
AI_DRIVER=openai
AI_PRESET=deepseek
AI_API_KEY=...
ADMIN_OPENIDS=<管理员 openid>
```

### 8.3 部署拓扑

```
CDN/网关 ─▶ letter-server（N 实例，无状态）
                ├─▶ Postgres
                └─▶ 微信 / AI（出网白名单）
```

### 8.4 CORS【已实现】

- 生产必须配置白名单；带凭证时不回显 `*`。
- 无 Origin 的请求（小程序、服务端）直接放行。
- CORS 头在统一响应出口统一写入：200、4xx/5xx、404/405 与 `OPTIONS` 预检响应都带 `Access-Control-Allow-Origin`，避免浏览器把业务失败误报成网络错误；白名单外来源不回显且返回 `403 FORBIDDEN_ORIGIN`。

### 8.5 数据库与备份【待改进】

- SQLite：备份 `progress.sqlite` + WAL；单写入者。
- Postgres：每日全量 + WAL 归档；`daily_quota`、`sessions`、`games` 增长最快，可按 `quota_date`/`expires_at` 归档。

### 8.6 微信配置【已实现】

- appid/secret 只放环境变量；`jscode2session` 超时 8s；错误只记录 errcode。
- 小程序需配置 request 合法域名；H5 需配置公众号网页授权域名。

### 8.7 AI 配置【已实现】

- `AI_PRESET` 决定默认 baseURL/model；自定义用 `AI_PRESET=custom`。
- 本地部署：`AI_PRESET=local`，`AI_API_KEY` 可空。
- 生产禁止 mock（除非显式允许）。

### 8.8 密钥管理【待改进】

- 生成：`npm run gen:secrets`。
- 存放：部署平台 Secret 管理，不进镜像/仓库。
- 轮换：按 6.4 目标实现双版本过渡。

### 8.9 监控与告警【待改进】

- 现有：结构化日志（JSON Lines）+ `X-Request-Id`。
- 目标指标：登录成功率、AI 失败率与时延、额度 429 比例、对局创建成功率、refresh 重放次数、DB 连接数。

### 8.10 容量与成本（估算，未实测）

- 剧本生成一次约数千 token；提问每次数百 token。成本与 `AI_MAX_TOKENS`、模型单价线性相关。
- 单局数据量（剧本 + 消息）约 20–60 KB。

---

## 9. 测试策略

### 9.1 测试分层

| 层级 | 内容 | 现状 |
| --- | --- | --- |
| 冒烟（进程内 + 临时 SQLite） | 登录、令牌、额度、游戏、进度、加密落库、冷静期、重启 | 【已实现】33 项 |
| 单元测试 | 剧本校验、进度合并、额度日计算 | 【待改进】 |
| 集成测试 | Postgres 真实实例 | 【待改进】 |
| 端到端 | 小程序/H5 真机全流程 | 【待改进】 |

### 9.2 冒烟覆盖（`npm run smoke`）

1. 微信 mock 登录、参数校验（含 `weapp` 别名与非法值提示）、管理员提升、非管理员 403；
2. access + refresh 轮换、旧 access 失效、旧 refresh 重放吊销整族；
3. 3 设备上限踢最旧；
4. 额度：`scope=guest/account`、5 次成功、第 6 次 429（含 limit/used/remaining/resetAt）、跨日重置（注入时钟）、管理员豁免、8 并发只放行 5；
5. 游戏：创建、结构（3 NPC / 5 幕 / ≥5 线索）、不下发 truth、列表、越权 404、提问、安全过滤（色情 + 暴力方法类敏感词）、提问上限、结束 409、复盘正确/错误；
6. 进度：匿名读写、缺设备号 401、登录自动合并、手动合并幂等；
7. 注销：冷静期、期内撤销、到期物理删除；
8. 加密落库：数据库文件中无 openid 明文；
9. 登出失效、access 过期 + refresh 续期、重启持久化；
10. 生产配置守卫；
11. CORS：白名单内回显、白名单外 403，且 401/403/404/405/429 与预检响应均带 `Access-Control-Allow-Origin`。

### 9.3 并发与跨日

- 并发扣额度：8 并发开局恰好 5 成功（SQLite 单语句原子）。
- 跨日：可控时钟推进 24h 后 `used=0`。
- access 过期：推进 3h 后 401，refresh 可续。

### 9.4 加密落库检查

直接读取 SQLite 文件（含 WAL/SHM）字节，断言不含 openid 明文；同时校验 `openid_enc` 以 `v1.` 开头、`openid_hash` 为 64 位 hex。

### 9.5 待补测试

- Postgres 实例上的并发扣减与设备上限；
- 真实微信/AI 沙箱联调；
- 剧本结构的 fuzz 与安全词回归集；
- 客户端弱网、重复提交、断网续读。

---

## 10. 风险与待定项

| # | 风险/待定 | 影响 | 计划 |
| --- | --- | --- | --- |
| 1 | AI 生成质量与结构稳定性 | 开局失败率、退款率 | 提示词迭代 + 结构重试 + 失败监控 |
| 2 | AI 时延（同步等待） | 开局体验、连接占用 | 异步任务化 + 轮询/推送【规划】 |
| 3 | AI 成本 | 运营成本 | 额度 + token 上限 + 缓存题材模板 |
| 4 | 剧透/越狱 | 体验与合规 | 输出过滤 + 红队用例回归 |
| 5 | Postgres 未实测 | 上线风险 | 集成测试 + 迁移工具 |
| 6 | 密钥轮换未实现 | 密钥泄露处置 | 双版本解密与重加密 |
| 7 | 通用限流缺失 | 刷接口 | 网关限流或应用中间件 |
| 8 | 小程序审核（AI 内容） | 上线时间 | 内容分级、举报与人工复审流程 |
| 9 | 好友房 | 产品范围 | 仅保留结构，不排期 |

---

## 11. 里程碑

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| M1 | 后端骨架、内容、匿名进度、健康检查 | 已完成（0.1.0） |
| M2 | 账号体系（手机号 + 短信）、角色、额度、双库 | 已完成（0.2.0，已被 M3 替代） |
| M3 | 微信授权、双令牌、游戏域、AI 适配器、进度合并、CORS/PG/冷静期 | 已完成（0.3.0） |
| M4 | Postgres 集成测试、密钥轮换、通用限流、监控指标 | 待排期 |
| M5 | 客户端联调（Taro）、真机验收、小程序审核材料 | 待排期 |
| M6 | 异步化开局、好友房结构验证 | 规划 |

---

## 附：与仓库 letter 原型的边界

- letter 原型（`index.html`）保持纯静态、零依赖、离线可用；本服务不改动其任何文件与隐私设置。
- 本服务的内容接口与 letter 的章节模型对应，但默认内容为演示用，正式部署用 `CONTENT_FILE` 指向仓库外 JSON。

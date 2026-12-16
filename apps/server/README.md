# letter 后端服务骨架（apps/server）

面向「微信小程序 + H5」双端的前端，提供**内容下发**与**匿名设备进度存取**两个能力的最小后端。
以 team 仓库 `letter` 的章节/题目/文案模型为原型底子，但本目录是**独立新项目**：不修改 `letter` 仓库任何既有文件，也不在仓库根级新增文件（根级工作区由前端负责），可整体拷进 monorepo 的 `apps/server`。

## 1. 技术选型

| 关注点 | 选择 | 理由 |
| --- | --- | --- |
| 运行时 | Node.js ≥ 22.18（当前验证 22.23.4） | 原生支持直接运行 TypeScript，**无构建步骤** |
| HTTP | `node:http` + 手写极简路由 | 只有 3 个接口，不引入 Express/Fastify，换框架只需改 `src/http/` 与 `src/app.ts` |
| 语言 | TypeScript，仅使用可擦除语法 | `erasableSyntaxOnly`，源码即产物；`tsc` 只做类型检查 |
| 存储 | `node:sqlite`（默认）/ 进程内 Map | 零第三方依赖；两者共用同一接口，可替换成 MySQL/Redis |
| 依赖 | **运行时零依赖** | 产物里没有 `node_modules`，`npm start` 直接可用 |

> `node:sqlite` 目前仍是实验特性，运行时会出现一次 `ExperimentalWarning`；`npm start`/`npm run dev` 已用 `--disable-warning=ExperimentalWarning` 屏蔽。生产若对稳定性要求高，可把驱动切到 `memory` 之外的第三方实现（见第 6 节）。

## 2. 目录结构

```
apps/server
├── .env.example                 环境变量样例（复制为 .env）
├── .gitignore                   忽略 node_modules / data / .env
├── package.json                 无 dependencies，仅声明 devDependencies（可选 typecheck）
├── tsconfig.json                仅类型检查（noEmit）
├── README.md
├── scripts
│   └── smoke.mjs                零依赖冒烟测试（自起服务、含重启持久化验证）
└── src
    ├── main.ts                  进程入口：加载配置、监听、优雅退出
    ├── app.ts                   组装依赖、请求主流程（日志 → CORS → 鉴权 → 路由 → 错误出口）
    ├── constants.ts             服务名/版本/API 前缀
    ├── config
    │   └── index.ts             环境变量读取与校验（ConfigError）
    ├── http
    │   ├── context.ts           RequestContext / ApiResult / RouteHandler 类型
    │   ├── router.ts            路由表（含 404 / 405）
    │   ├── cors.ts              CORS 头与预检
    │   ├── auth.ts              鉴权预留位（off | token）
    │   ├── body.ts              JSON 请求体读取（类型/体积限制）
    │   └── response.ts          JSON 响应输出
    ├── routes
    │   └── index.ts             路径与处理器绑定
    ├── controllers               参数解析与响应组装
    │   ├── health.controller.ts
    │   ├── content.controller.ts
    │   └── progress.controller.ts
    ├── services                  业务规则
    │   ├── content.service.ts   默认内容 / CONTENT_FILE 覆盖 + 校验 + 缓存
    │   └── progress.service.ts  进度校验、revision 乐观锁
    ├── repositories              数据访问（可替换）
    │   ├── progress.repository.ts        接口 + 工厂
    │   ├── memory-progress.repository.ts
    │   └── sqlite-progress.repository.ts
    ├── domain                    领域模型与校验
    │   ├── content.ts           LetterContent / Chapter 类型 + 校验器
    │   ├── progress.ts          ProgressState 类型 + 校验器
    │   └── device-id.ts         匿名设备标识解析与校验
    ├── data
    │   └── default-content.ts   内置默认内容（对应 letter 的 5 章 + 终章 + 彩蛋）
    ├── errors
    │   ├── app-error.ts         AppError（code/status/details）
    │   └── error-handler.ts     统一错误出口
    └── utils
        ├── logger.ts            结构化 JSON 日志（可换成 pino）
        └── id.ts                请求号
```

分层调用方向：`routes → controllers → services → repositories`，`domain` 只被 services/controllers 依赖，`http` 与 `errors` 为横切能力。

## 3. 运行

无需 `npm install`（运行时零依赖）：

```bash
cd apps/server
cp .env.example .env      # 可选，不建则用默认值
npm start                 # 等价于 node --env-file-if-exists=.env src/main.ts
npm run dev               # 带 --watch 热重启
```

默认监听 `0.0.0.0:3000`，数据落在 `apps/server/data/progress.sqlite`。

可选：类型检查（需要一次性安装开发依赖，不属于产物）

```bash
npm install               # 只装 devDependencies：typescript、@types/node
npm run typecheck
```

## 4. 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `development` | 仅用于日志/健康检查展示 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `3000` | 监听端口（0–65535） |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `DATA_DIR` | `./data` | 数据目录，SQLite 默认放这里 |
| `STORE_DRIVER` | `sqlite` | `sqlite`（持久化）/ `memory`（重启即清空） |
| `STORE_FILE` | `<DATA_DIR>/progress.sqlite` | 覆盖 SQLite 文件路径 |
| `CONTENT_FILE` | 空 | 用 JSON 文件覆盖内置内容，路径相对进程工作目录 |
| `CORS_ORIGINS` | `*` | `*` 表示任意来源；也可写逗号分隔白名单 |
| `CORS_ALLOW_CREDENTIALS` | `false` | 为 `true` 时回显具体来源而非 `*` |
| `CORS_MAX_AGE_SECONDS` | `600` | 预检缓存时间 |
| `AUTH_MODE` | `off` | `off`（匿名设备）/ `token`（需 Bearer） |
| `API_TOKEN` | 空 | `AUTH_MODE=token` 时必填，长度 ≥ 16 |
| `MAX_BODY_BYTES` | `65536` | 请求体上限（1024–1048576） |

配置不合法时进程以退出码 1 结束，并一次性列出全部问题（例如 `AUTH_MODE=token 时 API_TOKEN 必填且长度不少于 16 位`）。

## 5. 接口

统一响应体：

```json
{ "data": { } }
```

错误响应体（`X-Request-Id` 同时出现在响应头，便于对日志）：

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "进度状态不合法", "requestId": "…", "details": { "issues": [] } } }
```

所有接口响应带 `Cache-Control: no-store`。

### 5.1 `GET /api/health`

无需鉴权。

```json
{ "data": { "status": "ok", "service": "letter-server", "version": "0.1.0", "env": "development",
            "uptimeSeconds": 12, "store": "sqlite", "authMode": "off", "time": "2026-12-16T02:12:00.210Z" } }
```

### 5.2 `GET /api/content`

返回可配置的内容结构，字段与 `letter` 的 `CONFIG` 对应（详见 6.1）。

```bash
curl -s http://127.0.0.1:3000/api/content | head -c 200
```

`AUTH_MODE=token` 时该接口需要 `Authorization: Bearer <API_TOKEN>`（除健康检查外全部接口都要求）。

### 5.3 `GET /api/progress`

设备标识按优先级取：`X-Device-Id` 请求头 → `deviceId` 查询参数。

```bash
curl -s -H 'X-Device-Id: demo-device-0001' 'http://127.0.0.1:3000/api/progress'
```

```json
{ "data": { "deviceId": "demo-device-0001", "revision": 2,
            "state": { "chapter": 3, "solved": [1, 2], "jigsaw": { "size": 3, "order": [0,1,2,3,4,5,6,7,8] },
                       "jigsawChapter": 3, "muted": false },
            "updatedAt": "2026-12-16T02:12:48.000Z" } }
```

从未存档时返回 `revision: 0`、`state: null`（HTTP 200，前端少一个错误分支）。

### 5.4 `PUT /api/progress`

全量覆盖写入。`state` 缺失的可选字段取默认值；未知字段忽略。

```bash
curl -s -X PUT http://127.0.0.1:3000/api/progress \
  -H 'Content-Type: application/json' \
  -H 'X-Device-Id: demo-device-0001' \
  -d '{"baseRevision": 0, "state": {"chapter": 2, "solved": [1]}}'
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `state` | 是 | 见 6.2 |
| `baseRevision` | 否 | 不传=无条件覆盖；`0`=要求不存在（首次创建）；`n`=要求当前 revision 为 n，否则 409 |
| `deviceId` | 否 | 未使用请求头/查询参数时可放在请求体 |

`revision` 每次成功写入 +1，用于同一设备在小程序和 H5 双端并发写入时防覆盖（409 后先 GET 最新再合并重试）。

### 5.5 错误码

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | 设备标识/进度字段不合法，`details.issues` 列出具体字段 |
| 400 | `INVALID_JSON` | 请求体不是合法 JSON 或为空 |
| 403 | `FORBIDDEN_ORIGIN` | 浏览器 Origin 不在 `CORS_ORIGINS` 白名单 |
| 404 | `NOT_FOUND` | 路径不存在 |
| 405 | `METHOD_NOT_ALLOWED` | 路径存在但方法不支持，响应头带 `Allow` |
| 409 | `PROGRESS_CONFLICT` | `baseRevision` 与当前 `revision` 不一致，`details.currentRevision` 给出现值 |
| 401 | `UNAUTHORIZED` | `AUTH_MODE=token` 时缺少/错误 Bearer |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 `MAX_BODY_BYTES` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` 不是 `application/json` |
| 500 | `CONTENT_INVALID` | `CONTENT_FILE` 读取失败或结构不合法，`details.issues` 列出问题 |
| 500 | `INTERNAL_ERROR` | 未预期异常（堆栈只进日志，不回传） |

## 6. 数据模型

### 6.1 内容 `LetterContent`

```ts
interface LetterContent {
  meta: { title: string; her: string; me: string; version: string; locale: string };
  intro: { lines: string[]; startNew: string; startResume: string; tipNew: string; tipResume: string /* 含 {n} */ };
  copy: { lockWrong: string[]; quizWrong: string[]; hintEmpty: string };
  chapters: Chapter[];          // id 从 1 起、不可重复
  finalLetter: string;          // 含 {her} / {me} 占位符，由前端替换
  egg: string;
}

type Chapter =
  | { id: number; name: string; kind: 'lock';   intro: string; hints: string[]; letter: string; prompt: string; pin: string /* 4–8 位数字 */ }
  | { id: number; name: string; kind: 'quiz';   intro: string; hints: string[]; letter: string;
      questions: { q: string; options: string[] /* 2–6 项 */; answer: number }[] }
  | { id: number; name: string; kind: 'jigsaw'; intro: string; hints: string[]; letter: string;
      gridSize: number /* 2–6 */; imageUrl: string | null };
```

与 `letter` 原型的对应关系：

| letter `CONFIG` | 服务端字段 | 备注 |
| --- | --- | --- |
| `title` / `her` / `me` | `meta.*` | |
| `intro.lines`、`startNew`、`startResume`、`tipNew`、`tipResume` | `intro.*` | `{n}` 仍由前端替换 |
| `copy.lockWrong` / `quizWrong` / `hintEmpty` | `copy.*` | |
| `chapters[].id/name/kind/intro/hints/letter` | 同名 | |
| `chapters[].pin` + `prompt` | 同名 | 仅 `kind=lock` |
| `chapters[].questions[]` | 同名 | 仅 `kind=quiz` |
| `jigsawImage`（434KB Base64） | `kind=jigsaw` 的 `gridSize` + `imageUrl` | **不再内联 Base64**：留空则前端自绘占位图 |
| `finalLetter` / `egg` | 同名 | |

改动内容有两种方式：

1. 直接改 `src/data/default-content.ts`；
2. 推荐：`CONTENT_FILE=/absolute/path/content.json npm start`，把私密文案放在部署机、不进仓库（JSON 结构与上表一致）。

内容文件在首次请求时读取并校验，之后进程内缓存；校验失败返回 `CONTENT_INVALID` 并列出全部问题，不会半残地下发。

### 6.2 进度 `ProgressState`

与 `letter` 脚本内 `state` 一致：

```ts
interface ProgressState {
  chapter: number;              // 当前章节 id，必须是 content 中存在的 id
  solved: number[];             // 已通关章节 id，自动去重升序
  jigsaw: { size: number; order: number[] } | null;  // order 必须是 0..size²-1 的一个排列
  jigsawChapter: number;        // 0 或存在的章节 id
  muted: boolean;
}
```

默认值：`{ chapter: <首个章节 id>, solved: [], jigsaw: null, jigsawChapter: 0, muted: false }`。

校验在 `src/domain/progress.ts`，章节 id 依赖内容，因此新增章节后旧存档若指向已删除章节会被判 400（前端应先 GET 内容再迁移）。

### 6.3 存储结构

`sqlite` 驱动：

```sql
CREATE TABLE IF NOT EXISTS progress (
  device_id  TEXT PRIMARY KEY,   -- 匿名设备标识
  revision   INTEGER NOT NULL DEFAULT 1,
  state_json TEXT    NOT NULL,   -- ProgressState JSON
  created_at TEXT    NOT NULL,   -- ISO 时间
  updated_at TEXT    NOT NULL
);
```

写入使用 `revision` 条件更新做 CAS（`UPDATE … WHERE device_id=? AND revision=?` + `RETURNING`），跨进程并发也安全；WAL + `busy_timeout=5000`。

## 7. 替换数据层

`src/repositories/progress.repository.ts` 定义了唯一契约：

```ts
interface ProgressRepository {
  readonly driver: 'memory' | 'sqlite';
  get(deviceId: string): Promise<ProgressRecord | null>;
  save(input: { deviceId: string; state: ProgressState; baseRevision?: number }): Promise<ProgressRecord>;
  close(): Promise<void>;
}
```

替换步骤：新增实现（如 `mysql-progress.repository.ts`）→ 在 `createProgressRepository()` 工厂里按 `STORE_DRIVER` 分发（记得扩展 `StoreDriver` 联合类型与配置校验）。冲突语义要保留：`baseRevision` 不匹配时抛 `PROGRESS_CONFLICT`。

## 8. 扩展点

- **鉴权**：`src/http/auth.ts` 只依赖 `Principal`。接微信登录时在此处用 `code` 调 `code2Session` 换 `openid`，签发自定义登录态（JWT/session），控制器无需改动；`AUTH_MODE` 可扩展为 `off | token | wechat`。
- **CORS**：小程序请求不带 `Origin`，已直接放行；H5 走白名单校验。上线时把 `CORS_ORIGINS` 设为 H5 实际域名，需要携带 Cookie 时再开 `CORS_ALLOW_CREDENTIALS`。
- **日志**：`utils/logger.ts` 输出 JSON Lines，`requestId` 贯穿响应头与日志；替换为 pino 只需实现同一 `Logger` 接口。
- **限流/防刷**：当前未做。生产建议在网关或 `src/http/` 增加按 `deviceId`/IP 的固定窗口限流（进度写入是小请求，限流阈值可很低）。
- **答案校验**：`/api/content` 会把 `pin`、`answer` 一起下发（与静态版 `letter` 一致，谜题不是安全边界）。若要防作弊，可新增服务端校验接口，把答案留在服务端，前端只提交尝试值。
- **内容加密/私有化**：内容含私密文案，公开部署前建议启用 `AUTH_MODE=token` 并只对受信前端下发；`robots.txt`/`noindex` 的隐私设置属于 `letter` 静态页，本服务不改动。
- **部署**：单进程即可；反向代理做好 HTTPS、请求体上限与超时；进程用 systemd/pm2 托管，`SIGTERM` 已实现优雅退出（10s 兜底）。

## 9. 前端接入示例

```ts
// 微信小程序
wx.request({
  url: `${BASE_URL}/api/progress`,
  method: 'PUT',
  header: { 'content-type': 'application/json', 'X-Device-Id': deviceId },
  data: { baseRevision, state },
});

// H5
await fetch(`${BASE_URL}/api/progress`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', 'X-Device-Id': deviceId },
  body: JSON.stringify({ baseRevision, state }),
});
```

`deviceId` 建议在首启时生成随机串（UUID 去掉横线即可，需 8–64 位 `A-Za-z0-9_-`）并存入本地存储：小程序 `wx.setStorageSync`，H5 `localStorage`。它同时是小程序与 H5 关联同一份存档的凭据，**不要使用可枚举的自增 id**。

## 10. 已验证命令与结果

均在本机 Node v22.23.4 下实际执行：

```bash
cd apps/server

npm start                     # 启动成功，日志 server_started
curl -s http://127.0.0.1:3000/api/health      # 200 {"data":{"status":"ok",...}}
curl -s http://127.0.0.1:3000/api/content     # 200，5 个章节
curl -s -X PUT -H 'Content-Type: application/json' -H 'X-Device-Id: dev-test-0001' \
     -d '{"state":{"chapter":2,"solved":[1]}}' http://127.0.0.1:3000/api/progress   # 200 revision=1
curl -s -H 'X-Device-Id: dev-test-0001' http://127.0.0.1:3000/api/progress         # 200 读回同一份

npm run typecheck             # tsc --noEmit 通过，无错误
node scripts/smoke.mjs        # 15/15 通过
```

`smoke.mjs` 覆盖：健康检查、内容结构（5 章顺序与类型、无内联 Base64）、空存档读取、首次创建、读回、`baseRevision` 递增、409 冲突、缺失/非法设备标识、非法进度字段、非 JSON 请求体 415、CORS 预检与白名单拒绝、404/405、**重启进程后进度仍在（SQLite 持久化）**。

另手工验证过：`STORE_DRIVER=memory`（无持久化但读写正常）、`AUTH_MODE=token`（无 Token 401、带 Token 200）、`AUTH_MODE=token` 缺 `API_TOKEN` 启动即退出码 1、`CONTENT_FILE` 覆盖生效且非法内容返回 `CONTENT_INVALID` 并列出问题。

## 11. 已知限制

- 未做速率限制、请求去重与审计；`/api/progress` 的 `state` 只校验结构，不校验「通关逻辑是否真的发生过」（客户端可伪造自己的进度，仅影响其本人存档）。
- 进度是**匿名**的：知道 `deviceId` 即可读写该存档。作为情侣私密信件产品，建议配合 `AUTH_MODE=token` 或后续微信登录态绑定 `openid`。
- `node:sqlite` 为实验特性，跨大版本升级需回归；`memory` 驱动仅用于联调。
- 单实例部署；SQLite 不适合多实例共享写入，扩多实例时先换数据层实现（接口不变）。
- 内容文件在进程内缓存，修改 `CONTENT_FILE` 后需重启（不实现热加载）。
- 内置默认内容沿用了 `letter` 的私密文案与密码，仅作为骨架示例；正式部署请用 `CONTENT_FILE` 指向仓库外的文件，并确保 `.env`、`data/`、真实照片都不进公开仓库。

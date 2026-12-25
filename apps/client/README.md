# AI 剧本杀 · 双端客户端 MVP

基于原 `letter` 互动情书骨架改造的独立项目：**微信小程序 + H5** 双端，使用 Taro 4 + React 18 + TypeScript。工程配置、主题令牌与安全区方案保留，页面、内容与业务逻辑全部替换为「AI 剧本杀」MVP。

- 原仓库 `index.html`、`robots.txt` 未改动，H5 模板保留 `noindex,nofollow`
- 不复制原情书文案、密码与 434KB Base64 素材
- 后端未就绪时本地 Mock 可完整走通；配置 `TARO_APP_API_BASE` 后按服务端 v0.3 契约联调
- 本版本（0.3.0）按服务端 README 对齐了 `{data}` 解包、错误码、题材 id、剧本结构、列表 `items`、`actId/culpritId` 与进度契约

---

## 1. 功能与页面流程

```text
首页（登录态 / 每日额度 / 继续对局 / 开发演示登录）
  ├── 题材选择（服务端 GET /api/themes；Mock/离线用本地 3 个题材）
  │     └── 剧本开场（背景 / 角色）
  │           └── 五幕推理（本地状态机）
  │                 ├── 自由提问（POST /api/games/:id/ask）
  │                 └── 指认 → 复盘（POST /api/games/:id/finish）
  ├── 对局记录（GET /api/games → items）
  ├── 个人中心（账号 / 额度 / 注销）
  └── 管理员入口（占位）
```

五幕固定为：入局 → 初勘现场 → 众声喧哗 → 暗流再探 → 指认真凶。

本地状态机：

- 搜证幕搜完所有地点才能进入下一幕
- 讨论幕追问完所有证词才能结束
- 游客可完整试玩第一幕，进入第二幕时弹登录门槛
- 线索、追问、问答、幕数即写本地；刷新可继续（需应用外壳可加载）

---

## 2. 登录与鉴权（服务端 v0.3）

### 小程序

`Taro.login()` 取 code → `POST /api/auth/wechat`

```json
{
  "code": "wx.login 返回的 code",
  "platform": "miniapp",
  "deviceId": "本机持久化设备号",
  "deviceName": "WeChat MiniProgram"
}
```

服务端只接受 `platform: "miniapp" | "h5"`（不是 `weapp`）。

### H5

- **微信内**：跳转公众号 OAuth（`snsapi_userinfo`），回跳后取 `code` 调 `/api/auth/wechat`，`platform: "h5"`。需要 `TARO_APP_OAUTH_APPID` 与公众号回调域名。
- **微信外**：游客仅试玩第一幕。
- **桌面 H5 演示登录**：页面显示「开发演示登录」，使用服务端微信 mock 驱动（`code: "mock:demo-h5"`）换取真实双令牌，便于联调；服务端 `WECHAT_DRIVER=real` 时会失败并展示服务端错误。
- 未配置 `TARO_APP_API_BASE` 时，「离线体验登录（Mock）」使用本地账号。

### 令牌

- 服务端返回 `accessToken` / `refreshToken` / `accessExpiresAt`（ISO）/ `refreshExpiresAt`，客户端按 ISO 时间存储。
- 所有请求带 `Authorization: Bearer` 与 `X-Device-Id`。
- access 剩余不足 60 秒主动刷新；401 刷新一次并重放原请求。
- 刷新响应的 `accessToken` / `refreshToken` 会整体覆盖本地存储（服务端每次轮换）。
- **只有刷新明确失败（401/403）才清登录态**；断网或 5xx 保留本地会话。
- 兼容网关/CORS 把 401 表现成网络错误的场景：带 refresh token 时会兜底续期一次再重放。

---

## 3. 接口契约与适配

统一响应：成功 `{ "data": ... }`；失败：

```json
{
  "error": {
    "code": "DAILY_LIMIT_REACHED",
    "message": "今日免费局数已用完，明天再来",
    "requestId": "…",
    "details": { "limit": 5, "used": 5, "remaining": 0, "resetAt": "…" }
  }
}
```

| 方法 | 路径 | 客户端处理 |
| --- | --- | --- |
| POST | `/api/auth/wechat` | 解包 `data`，映射 `member → user`，保存双令牌 |
| POST | `/api/auth/refresh` | 轮换双令牌并更新存储 |
| GET | `/api/me` | 映射 `PublicUser` |
| GET | `/api/themes` | 取 `data.themes`，使用服务端 `id` / `name` / `styles` |
| POST | `/api/games` | `{ theme: themeId, style, themeId }`，映射 `GameDetailView` |
| GET | `/api/games/:id` | 映射公开剧本与 `review`/`messages` |
| POST | `/api/games/:id/ask` | `{ question, actId }` → `{ answer, remainingAsks, askCount }` |
| POST | `/api/games/:id/finish` | `{ culpritId, reasoning? }` → `{ review, game }` |
| GET | `/api/games` | 取 `data.items`，空数组兜底，记录页有错误边界 |
| GET | `/api/quota` | 取 `limit/used/remaining/resetAt/unlimited`；`scope` 若服务端返回则使用，否则按登录态推导 |
| GET/PUT | `/api/progress` | PUT `{ state, baseRevision }`，按服务端章节模型映射 |
| POST | `/api/progress/merge` | 登录后 `{ deviceId }` 合并匿名进度（幂等） |

### 题材

- 预设以 `GET /api/themes` 为准，创建对局提交 `theme: <id>` 与 `style`（风格必须在该题材 `styles` 内）。
- 本地 3 个题材只在 **Mock / 离线回退** 使用；页面会明确提示「本地 Mock 题材」或「离线回退，仅供查看」。
- 自定义题材只在 Mock 模式可用；服务端只接受预设题材 id。
- 离线且配置了 API 时，创建按钮禁用，避免把本地题材 id 提交给服务端。

### 剧本映射

服务端公开剧本不含 `truth` 与 NPC `secret`，客户端适配层（`src/services/serverAdapter.ts`）做容错映射：

- `npcs` → 角色卡（`identity` / `personality` + `publicGoal`）
- `acts` → 固定五幕，按位置映射 `opening / investigation / discussion / investigation / accusation`
- `acts[].clueIds` + `clues` → 搜证点；缺失时按 `clue.actId` 回退
- `acts[].dialogues` → 证词；缺失时用 NPC 公开目标兜底
- `acts` 少于 5 幕时补齐占位幕；线索、角色缺失都返回空数组，不抛错
- 结束后的 `review` 映射为复盘页数据；服务端未返回时回退本地 Mock 复盘
- 提问页、剧本页、复盘页均有「缺少对局 / 剧本结构不完整 / 未结束」的防护

### 错误处理

| 状态/错误码 | 客户端行为 |
| --- | --- |
| `401 SESSION_EXPIRED` / `UNAUTHORIZED` | 刷新一次并重放；刷新失败才清登录态 |
| `403 FORBIDDEN` / `FORBIDDEN_ORIGIN` | 展示服务端 `message`，不重试 |
| `429 DAILY_LIMIT_REACHED` | 展示服务端文案 + `resetAt` 的本地时间，并刷新额度 |
| `429 ASK_LIMIT_REACHED` | 展示服务端文案 + 剩余提问次数 |
| `409 GAME_FINISHED` / `PROGRESS_CONFLICT` | 展示业务文案；进度冲突会拉取 revision 后重试一次 |
| 网络错误 | 剧本读取回退缓存，记录回退本地进度 |

---

## 4. 进度同步

服务端进度是 letter 章节模型：

```ts
state = { chapter: 1..5, solved: number[], jigsaw: null, jigsawChapter: 0, muted: false }
```

客户端映射：

- `chapter` = 最近一局当前幕（1–5），已完结固定 5
- `solved` = 已完成的幕 id 列表
- 本地仍保留完整的对局细节（线索、证词、问答、指认、复盘），进度文件为 `scriptkill_progress_v1`
- 登录后依次执行 `POST /api/progress/merge` → `GET /api/progress` → `PUT /api/progress`（带 `baseRevision`）
- 服务端进度只用于恢复「更靠后的幕」，不会覆盖本地已有线索与问答
- 跨设备只恢复粗粒度幕数；剧本包缓存与对局细节仍以本机为准（已知限制）

游客进度写入时使用 `X-Device-Id`，服务端按匿名设备存储；登录时自动/手动合并。

---

## 5. 本地数据、Mock 与离线

### 剧本包缓存

- 键：`scriptkill_pack_cache_v1`，最近 6 局
- 默认缓存优先；复盘页 `preferRemote` 强制拉服务端详情以获取 `review`
- 断网时仍可读缓存继续推理

### Mock

`TARO_APP_API_BASE` 为空时：

- 本地 3 个题材、3 个完整剧本、模板化自定义题材
- 关键词规则问答、游客 1 局/账号 5 局、游客 3 问/账号 20 问
- Mock 会抛与服务端同构的 401/403/429，页面逻辑一致

### 离线兜底说明（准确版）

H5 **没有注册 Service Worker**。断网后：

- 已打开且 JS 已加载的页面可以继续读取本地剧本缓存与进度
- 断网后**刷新页面无法重新加载应用外壳**（index.html / JS / CSS 需要网络）
- 如需「断网刷新仍可打开」，需要后续接入 Service Worker 预缓存或离线包；当前 README 不声称支持

---

## 6. 存储键

| 键 | 作用 |
| --- | --- |
| `scriptkill_access_token_v1` | access token |
| `scriptkill_refresh_token_v1` | refresh token |
| `scriptkill_access_expires_v1` | access 过期时间戳（由 `accessExpiresAt` 解析） |
| `scriptkill_user_v1` | 用户信息 |
| `scriptkill_device_id_v1` | 匿名进度设备号 |
| `scriptkill_progress_v1` | 本地对局进度（含复盘） |
| `scriptkill_progress_revision_v1` | 服务端进度 revision（乐观锁） |
| `scriptkill_pack_cache_v1` | 剧本包缓存 |
| `scriptkill_themes_cache_v1` | 题材缓存 |
| `scriptkill_mock_*` | Mock 对局、进度、提问计数 |

---

## 7. 目录结构

```text
apps/client
├── config/                      # Taro 编译配置（dist/h5 / dist/weapp、路径别名）
├── src/
│   ├── app.config.ts / app.tsx / app.scss
│   ├── index.html               # H5 模板（noindex,nofollow）
│   ├── theme/                   # 主题令牌与 mixin
│   ├── content/                 # 类型、题材、Mock 剧本种子、五幕构建、复盘
│   ├── store/
│   │   ├── storage.ts           # 跨端存储适配
│   │   ├── device.ts            # X-Device-Id 生成与持久化
│   │   ├── auth.ts              # token / user / 过期时间
│   │   └── progress.ts          # 本地对局进度模型与归一化
│   ├── services/
│   │   ├── http.ts              # {data} 解包、错误码、401 刷新、设备头
│   │   ├── serverAdapter.ts     # 服务端题材/剧本/列表/复盘/进度映射
│   │   ├── api.ts               # 真实接口 / Mock 分流
│   │   ├── mock.ts / mockStore.ts
│   │   ├── auth.ts              # 小程序登录、H5 OAuth、演示登录
│   │   ├── game.ts              # 剧本/题材缓存与降级
│   │   └── progress.ts          # 进度映射、merge、PUT、revision
│   ├── hooks/                   # useAuth / useQuota / useLocalProgress
│   ├── components/              # AppButton、PaperCard、TopBar、QuotaBadge、
│   │                            # ClueCard、LoginGate、ErrorBoundary、EmptyState…
│   ├── pages/                   # index / themes / intro / game / ask / result /
│   │                            # records / profile / admin
│   └── utils/                   # routes / navigation / date
├── types/global.d.ts
├── .env.development / .env.production
├── project.config.json
├── package.json / tsconfig.json / babel.config.js
└── README.md
```

---

## 8. 运行、构建与联调

环境：Node.js ≥ 18、pnpm。

```bash
# 仓库根目录
pnpm install

cd apps/client
pnpm dev:h5        # H5 开发，默认 http://localhost:10086
pnpm dev:weapp     # 小程序 watch，产物 dist/weapp
pnpm typecheck     # tsc --noEmit
pnpm build:h5      # 生产构建，产物 dist/h5
pnpm build:weapp   # 生产构建，产物 dist/weapp
```

H5 静态预览：

```bash
cd apps/client
python3 -m http.server 4173 --directory dist/h5
```

微信开发者工具：导入 `apps/client`（`miniprogramRoot` 指向 `dist/weapp/`），先构建；默认 `touristappid`，联调前替换 AppID。

### 联调真实后端

```bash
# apps/client/.env.development / .env.production
TARO_APP_API_BASE=http://127.0.0.1:3000
TARO_APP_OAUTH_APPID=wx1234567890abcdef   # 仅 H5 微信内授权需要
```

- 后端需允许客户端 Origin 的 CORS（含 `Authorization`、`X-Device-Id`）
- 小程序需配置 request 合法域名
- 桌面 H5 可直接用「开发演示登录」联调（服务端 `WECHAT_DRIVER=mock`）
- 未配置 API 时不会发出任何网络请求

---

## 9. 已验证

本机实际执行：

```bash
pnpm install
cd apps/client && pnpm typecheck                     # 0 error
cd apps/client && pnpm build:h5                      # 成功，dist/h5
cd apps/client && pnpm build:weapp                   # 成功，dist/weapp
```

真实服务端（`/home/trae/ai-mystery/work/server/server`，v0.3.0，mock 微信/AI）联调：

1. 桌面 H5「开发演示登录」→ 服务端 `/api/auth/wechat` 200，首页显示 5/5 额度
2. 题材页显示服务端 6 个题材（民国宅邸等）与服务端 `styles`
3. 生成剧本 → 五幕通关：搜证、追问、指认陆停舟 → 复盘「指认成功 / 80 分」
4. 对局记录 `{items}` 正常渲染：已完结 / 80 分 / 指认正确，无白屏
5. 个人中心额度 4/5（服务端 limit=5），游客与账号文案分开
6. 自由提问发送「案发时你在哪里？」→ 服务端回答，剩余 19 问
7. 进入第二幕后 `GET /api/progress` 返回 `revision=9, state.chapter=2, solved=[1]`
8. Playwright 验证：临近过期自动 `/api/auth/refresh` 200 且 token 更新；伪造 access 后 401（浏览器侧表现为网络错误）→ 刷新 → 重放成功，双 token 轮换

未验证：真实微信/AI 供应商、公众号 OAuth 回跳、微信开发者工具与真机；服务端错误响应在部分 CORS 配置下缺少响应头时，浏览器可能仍显示网络错误。

---

## 10. 已知限制

1. 服务端进度沿用 letter 章节模型，只能同步「最近一局当前幕」，跨设备不恢复线索/问答细节。
2. 服务端只接受预设题材与风格；自定义题材仅 Mock 可用。
3. Mock 的「AI」为关键词规则，剧本为内置种子 + 模板；服务端 mock AI 生成 2 个搜证点/幕，非固定 3 个。
4. 服务端真实错误分支（401/403/429）若未带 CORS 头，浏览器侧会表现为网络错误；客户端已对 401 做续期兜底，403/429 的明确文案需要服务端错误响应补 CORS。
5. H5 无 Service Worker，断网刷新无法重新加载应用外壳。
6. 管理员入口为占位；无自动化测试与 CI。
7. 注销只清本地登录态，未调用服务端 `/api/auth/logout`。

---

## 11. 后续扩展点

- 进度升级为按对局/线索/问答的字段级合并（当前服务端 state 为章节模型）
- 接入服务端 `/api/auth/logout` 与 refresh token 吊销
- H5 Service Worker 预缓存，支持断网刷新
- 管理后台接口与 RBAC
- 为 `http.ts`、`serverAdapter.ts`、`progress.ts` 补单元测试
- 服务端题材/剧本结构变更时，仅需调整 `serverAdapter.ts`

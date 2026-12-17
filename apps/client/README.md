# AI 剧本杀 · 双端客户端 MVP

基于原 `letter` 互动情书骨架改造的独立项目：**微信小程序 + H5** 双端，使用 Taro 4 + React 18 + TypeScript。保留原有工程配置、主题令牌与安全区/构建方案，页面、内容与业务逻辑全部替换为「AI 剧本杀」MVP。

- 原仓库 `index.html`、`robots.txt` 未改动，H5 模板继续保留 `noindex,nofollow`
- 不复制原情书的文案、密码与 434KB Base64 素材，剧本内容全部重写
- 零新增框架、零新增运行时依赖；后端未就绪时本地 Mock 可完整走通

---

## 1. 功能与页面流程

```text
首页（登录态 / 每日额度 / 继续对局）
  ├── 题材选择（3 个预设 + 自定义题材 + 叙事风格）
  │     └── 剧本开场（背景 / 死者 / 角色介绍）
  │           └── 五幕推理（本地状态机）
  │                 ├── 自由提问（AI 模拟问答）
  │                 └── 指认 → 复盘（真相 / 动机 / 手法 / 得分）
  ├── 对局记录
  ├── 个人中心（账号 / 额度 / 最高分 / 注销）
  └── 管理员入口（占位）
```

五幕结构固定为：

1. **入局**：剧本开场，读角色与关系
2. **初勘现场**：3 个搜查点，收集第一组线索
3. **众声喧哗**：3 份证词，逐条追问
4. **暗流再探**：3 个新增搜查点，补齐关键证据
5. **指认真凶**：在 4 名嫌疑人中选 1 人提交

本地状态机规则：

- 搜证幕必须搜完所有地点才能进入下一幕
- 讨论幕必须追问完所有证词才能结束
- 游客可以完整玩完第一幕，尝试进入第二幕时弹出登录门槛
- 每步线索、追问、提问与幕数都即写本地，刷新/断网可继续

---

## 2. 登录与鉴权

### 小程序

`Taro.login()` 取 code → `POST /api/auth/wechat { code, platform: 'weapp' }` → 存 access / refresh token 与用户信息。

### H5

- **微信内**：跳转公众号 OAuth（`snsapi_userinfo`），回跳后读取 URL 上的 `code`，调用 `POST /api/auth/wechat { code, platform: 'h5' }` 换取登录态。
  - 需要配置 `TARO_APP_OAUTH_APPID`，并在微信公众平台配置授权回调域名。
  - 回跳地址使用当前页面 `origin + pathname`，处理完 code 后自动从地址栏清理。
- **微信外**：游客态，可试玩第一幕（每日 1 局），不能推进到第二幕。

### 令牌

- 存储：access token、refresh token、过期时间、用户信息（见第 6 节键名）。
- 请求自动带 `Authorization: Bearer <accessToken>`。
- access token 剩余不足 60 秒时主动刷新；收到 401 时刷新一次并重放原请求。
- 刷新使用单飞 Promise，避免并发 401 触发多次刷新。
- 刷新失败会清空登录态并回到游客/未登录状态。
- 退出登录只清登录态，本地对局进度保留，重新登录后再与远端合并。

### 本地 Mock 登录

`TARO_APP_API_BASE` 为空时，页面显示「离线体验登录（Mock）」：

- 生成 mock token 与 `试用侦探` 账号，用于 H5 预览完整五幕
- 不发起任何网络请求，仅用于联调/演示
- 配置真实后端后该入口失效，改走微信登录

登录成功后自动执行进度同步：`GET /api/progress` → 与本地按 `updatedAt` 合并 → `PUT /api/progress`。

---

## 3. 接口契约

基地址由 `TARO_APP_API_BASE` 注入；错误响应建议返回 `{ "message": "..." }`。

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| POST | `/api/auth/wechat` | `{ code, platform: 'weapp' \| 'h5' }` | `AuthResponse` |
| POST | `/api/auth/refresh` | `{ refreshToken }` | `AuthResponse` |
| GET | `/api/me` | — | `UserProfile` |
| GET | `/api/themes` | — | `ThemePreset[]` |
| POST | `/api/games` | `{ theme, themeId?, style }` | `{ game, script }` |
| GET | `/api/games/:id` | — | `{ game, script }` |
| POST | `/api/games/:id/ask` | `{ question, act }` | `{ answer, remaining }` |
| POST | `/api/games/:id/finish` | `{ accusedId, clueIds, asked }` | `{ game, review }` |
| GET | `/api/games` | — | `GameSummary[]` |
| GET | `/api/quota` | — | `QuotaInfo` |
| GET | `/api/progress` | — | `ProgressState \| null` |
| PUT | `/api/progress` | `ProgressState` | `ProgressState` |

关键字段（完整定义见 `src/content/types.ts`）：

```ts
AuthResponse = { user, accessToken, refreshToken, expiresIn }
UserProfile = { id, nickname, avatarUrl?, provider, role, createdAt? }

ThemePreset = { id, title, tagline, description, tags, difficulty, players, duration, accent }

GameSummary = {
  id, title, themeTitle, style,
  status: 'playing' | 'finished',
  createdAt, finishedAt?, score?, correct?, actReached
}

ScriptPack = {
  seedId, themeId, themeTitle, title, logline, background,
  victim, victimProfile, style, characters, acts, clues, truth, createdAt
}

QuotaInfo = { date, limit, used, remaining, resetAt, scope: 'guest' | 'user' }

ProgressState = {
  version, updatedAt, lastGameId,
  games: Record<gameId, GameProgress>
}
```

`theme` 传展示标题（预设或自定义）；`themeId` 仅预设时传，便于后端命中固定剧本模板。`finish` 需要带上 `clueIds` 与 `asked` 以便后端计分与复盘。

### 错误处理

| 状态 | 客户端行为 |
| --- | --- |
| 401 | 尝试 `/api/auth/refresh`，成功则重放一次；失败清空登录态并提示重新登录 |
| 403 | 展示业务提示（如游客越权、对局已结束），不自动重试 |
| 429 | 展示额度/频率提示，读取 `retry-after` 或 `retryAfter` 字段，页面可刷新额度 |
| 网络错误 | 剧本读取回退本地缓存，记录回退本地进度，不白屏 |

---

## 4. 本地数据与离线策略

### 剧本包缓存

- 键：`scriptkill_pack_cache_v1`，最近 6 局（LRU）
- `loadGameBundle(id)` 缓存优先：命中直接使用，未命中再请求远端并写入缓存；剧本内容不可变，断网后仍能阅读与继续推理
- 题材列表同样缓存（`scriptkill_themes_cache_v1`），远端失败时回退缓存 / 内置预设

### 进度

- 键：`scriptkill_progress_v1`
- 每局保存：当前幕、已搜地点、已获线索、已追问证词、提问数、对话、指认、得分
- 所有字段读入时归一化，损坏或旧结构自动丢弃，不抛错
- 登录后 `GET /api/progress` 与本地合并：同一局按 `updatedAt` 取较新，其他局全部保留，再 `PUT` 回后端

### 每日额度

- `GET /api/quota` 展示在首页、题材页、个人中心
- Mock 规则：游客每日 1 局，登录后每日 3 局；按本地日期统计当天创建的对局
- Mock 提问限制：游客每局 3 问，登录后每局 20 问，超出返回 429

---

## 5. Mock 模式

`TARO_APP_API_BASE` 留空时：

- 题材、剧本、对局、额度、问答全部走 `src/services/mock.ts`
- 内置 3 个完整预设剧本（雾港旅店 / 月面第七码头 / 末班地铁），每个 4 名嫌疑人、6 条线索、3 份证词、5 幕
- 自定义题材使用通用五幕骨架生成一份可玩剧本
- 问答为关键词规则模拟（能回答人物、动机、手法、时间线与具体线索）
- 对局写入本机 mock 存储，可跨刷新继续
- Mock 的登录/提问/额度限制会抛出与真实接口一致的 401 / 403 / 429 错误，页面按同一套逻辑处理

---

## 6. 存储键

| 键 | 作用 |
| --- | --- |
| `scriptkill_access_token_v1` | access token |
| `scriptkill_refresh_token_v1` | refresh token |
| `scriptkill_access_expires_v1` | access token 过期时间戳 |
| `scriptkill_user_v1` | 用户信息 |
| `scriptkill_progress_v1` | 本地对局进度 |
| `scriptkill_pack_cache_v1` | 剧本包缓存（最近 6 局） |
| `scriptkill_themes_cache_v1` | 题材缓存 |
| `scriptkill_mock_games_v1` | Mock 对局与剧本 |
| `scriptkill_mock_progress_v1` | Mock 远端进度（模拟 `/api/progress`） |
| `scriptkill_mock_ask_v1` | Mock 提问次数 |

所有读写都经 `src/store/storage.ts`，H5 落 localStorage，小程序落 wx storage，异常统一兜底。

---

## 7. 目录结构

```text
apps/client
├── config/                      # Taro 编译配置（dist/h5 / dist/weapp、路径别名）
├── src/
│   ├── app.config.ts            # 9 个页面路由
│   ├── app.tsx / app.scss       # 入口与全局氛围背景
│   ├── index.html               # H5 模板（noindex,nofollow）
│   ├── theme/                   # 主题令牌与 mixin（沿用并扩展）
│   ├── content/                 # 类型、题材、剧本种子、五幕构建、复盘计算
│   ├── store/
│   │   ├── storage.ts           # 跨端存储适配
│   │   ├── auth.ts              # token / user / 过期时间
│   │   └── progress.ts          # 进度模型、校验、合并、本地记录
│   ├── services/
│   │   ├── http.ts              # 请求封装、401 刷新、错误类型与文案
│   │   ├── api.ts               # 接口门面（真实 HTTP / Mock 分流）
│   │   ├── mock.ts              # 本地 Mock 业务实现
│   │   ├── mockStore.ts         # Mock 对局、额度、提问计数
│   │   ├── auth.ts              # 小程序登录、H5 OAuth、登出、续期
│   │   ├── game.ts              # 剧本/题材缓存与降级
│   │   └── progress.ts          # 登录后进度合并与回写
│   ├── hooks/                   # useAuth / useQuota / useLocalProgress
│   ├── components/              # AppButton、PaperCard、TopBar、Tag、ClueCard、
│   │                            # QuotaBadge、LoginGate、EmptyState、LoadingState、ScreenShell
│   ├── pages/
│   │   ├── index/               # 首页
│   │   ├── themes/              # 题材选择
│   │   ├── intro/               # 剧本开场 / 角色
│   │   ├── game/                # 五幕状态机
│   │   ├── ask/                 # 自由提问
│   │   ├── result/              # 指认复盘
│   │   ├── records/             # 对局记录
│   │   ├── profile/             # 个人中心 / 注销
│   │   └── admin/               # 管理员占位
│   └── utils/                   # routes、navigation、date
├── types/global.d.ts
├── .env.development / .env.production
├── project.config.json
├── package.json / tsconfig.json / babel.config.js
└── README.md
```

分层原则：页面只编排流程；剧本内容与类型在 `content`；状态与存储在 `store`；接口与降级在 `services`；视觉令牌在 `theme`。

---

## 8. 运行与构建

环境：Node.js ≥ 18、pnpm。

依赖装在仓库根目录（`pnpm-workspace.yaml` 已声明 `apps/*`），**交付包不含 node_modules**。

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

微信开发者工具：

1. 导入 `apps/client`（`project.config.json` 的 `miniprogramRoot` 指向 `dist/weapp/`）
2. 先运行 `pnpm build:weapp` 或 `pnpm dev:weapp`
3. 默认 `touristappid`，联调/发布前替换 AppID

### 联调真实后端

```bash
# apps/client/.env.development
TARO_APP_API_BASE=https://api.example.com
TARO_APP_OAUTH_APPID=wx1234567890abcdef
```

- H5 跨域需后端允许 CORS；小程序需配置 request 合法域名
- 公众号登录需在微信公众平台配置授权回调域名
- 未配置 API 时不会发出任何网络请求

---

## 9. 已验证

本机实际执行通过：

```bash
pnpm install                        # 依赖安装成功
cd apps/client && pnpm typecheck    # 0 error
cd apps/client && pnpm build:h5     # 成功，dist/h5
cd apps/client && pnpm build:weapp  # 成功，dist/weapp
```

H5 生产产物 + 本地静态服务，在浏览器中按手机视口走查：

1. 首页游客态：标题、额度 1/1、Mock 登录入口
2. 选题材 → 生成剧本 → 剧本开场 → 进入第一幕
3. 游客点击「开始搜证」→ 弹出「把故事读完」登录门槛
4. Mock 登录 → 完成后进入第二幕，3 个搜查点全部可搜，线索夹出现 3 条线索
5. 第三幕追问 3 份证词 → 第四幕搜证 3 处 → 第五幕指认沈砚
6. 复盘页显示「指认成功」、90 分、动机/手法/关键线索
7. 自由提问发送「谁最可疑？」，收到模拟回复
8. 对局记录显示「已完结 / 90 分 / 指认正确」
9. 个人中心显示 Mock 账号、每日额度；管理员入口显示占位页

未验证：真实后端联调、H5 微信内公众号授权回跳、微信开发者工具与真机。这三项需要外部环境与 AppID。

---

## 10. 已知限制

1. Mock 的「AI」是关键词规则模拟，不是真实大模型；剧本为内置种子 + 模板构建。
2. 自定义题材使用通用五幕骨架，人物与线索是通用版本。
3. 游客仅第一幕；H5 微信外只能游客试玩。Mock 模式额外提供体验账号用于本地预览。
4. 真实 401/refresh、H5 OAuth、微信登录未在真实后端/微信环境跑过；Mock 会抛同构的 401/403/429 供 UI 走查。
5. 管理员入口为占位，未实现后台接口与 RBAC。
6. 多端同步采用「同一局取较新」，暂不做线索级字段合并。
7. 无自动化测试与 CI，仍以人工走查为主。

---

## 11. 后续扩展点

- 接真实 AI 剧本生成：`POST /api/games` 由后端生成并下发 `ScriptPack`
- 接真实问答：`/api/games/:id/ask` 接大模型与内容安全审核，前端已按契约预留
- 账号体系：refresh token 轮换、注销即吊销、设备管理
- 管理后台：`/api/admin/*` + role 校验，替换 `pages/admin` 占位
- 进度合并升级：按线索/提问做字段级合并，支持多设备并行
- 运营能力：题材上下架、每日额度策略、分享卡片与订阅消息
- 质量保障：为 `store/progress.ts`、`services/http.ts`、Mock 额度逻辑补单元测试

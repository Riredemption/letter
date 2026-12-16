# letter-client · 微信小程序 + H5 双端骨架

基于团队仓库 `letter` 的互动情书原型，重新设计的独立跨端前端骨架。原有 `index.html` 与 `robots.txt` **未做任何改动**，本项目全部代码位于 `apps/client`。

- 一端代码，同时构建 H5 与微信小程序
- 内容与页面逻辑解耦：文案、关卡、密码、终章、彩蛋全部来自配置
- 后端未就绪时默认离线可用：内容用静态配置兜底，进度写本地存储

---

## 1. 技术选型

**Taro 4.3.3 + React 18 + TypeScript + Sass + Webpack5**

| 维度 | Taro（选用） | uni-app（未选用） |
| --- | --- | --- |
| 团队技术栈 | React + TS，和现有 Web 经验一致，类型提示完整 | Vue 生态，需要切换心智 |
| 工程可控性 | 配置即路由（`app.config.ts`），无隐藏运行时约定 | CLI 与 HBuilderX/Vite 版本耦合更紧，排障成本高 |
| 双端产物 | `dist/h5` 与 `dist/weapp` 分离，H5 直接静态托管 | 同样可双端，但目录与产物约定更重 |
| 扩展性 | 页面/组件/hook 分层自由，第三方库接入成本低 | 依赖 uni 插件市场，定制受限 |

结论：团队以 React/TypeScript 为主，且项目是内容驱动的小体量单页流程，Taro 的心智负担与产物结构更简单，故选 Taro。

---

## 2. 目录结构

```text
apps/client
├── config/                     # Taro 编译配置
│   ├── index.ts                # 双端配置、dist/h5 与 dist/weapp、路径别名
│   ├── dev.ts
│   └── prod.ts
├── src/
│   ├── app.config.ts           # 页面路由与导航栏
│   ├── app.tsx                 # 应用入口，仅挂载全局样式
│   ├── app.scss                # 全局背景、字体、主题 CSS 变量
│   ├── index.html              # H5 模板（保留 noindex,nofollow）
│   ├── theme/                  # 主题层
│   │   ├── tokens.scss         # 颜色/字号/间距/圆角/安全区变量
│   │   └── mixins.scss         # 信纸、按钮重置、安全区、动效降级
│   ├── content/                # 内容配置层（页面不写死文案）
│   │   ├── types.ts            # LetterContent / Chapter / Flow 类型
│   │   ├── letter.ts           # 昵称、屏幕流程、章节、终章、彩蛋
│   │   └── index.ts            # 静态内容导出 + 远端内容结构校验
│   ├── store/                  # 状态与本地存储层
│   │   ├── progress.ts         # 进度模型、归一化、顺序解锁等纯函数
│   │   ├── storage.ts          # Taro storage 适配（H5=localStorage）
│   │   └── useProgress.ts      # 进度 hook：本地优先 + 远端后台同步
│   ├── services/               # 接口客户端层
│   │   ├── http.ts             # Taro.request 封装、超时、错误归一
│   │   ├── content.ts          # GET /api/content + 本地兜底
│   │   ├── progress.ts         # GET / PUT /api/progress
│   │   └── health.ts           # GET /api/health
│   ├── hooks/
│   │   └── useContent.ts       # 页面统一取内容（远端优先、本地兜底）
│   ├── components/
│   │   ├── ScreenShell/        # 安全区 + 竖屏居中容器
│   │   ├── PaperCard/          # 信纸卡面
│   │   ├── AppButton/          # 主/次按钮
│   │   ├── StageHeader/        # 信匣入口 + 进度点
│   │   ├── HintPanel/          # 逐条提示
│   │   ├── LockPuzzle/         # 数字密码锁
│   │   ├── QuizPuzzle/         # 问答关
│   │   └── JigsawPuzzle/       # 九宫格占位
│   ├── pages/
│   │   ├── index/              # 开场
│   │   ├── chapter/            # 关卡（lock / quiz / jigsaw）
│   │   ├── unlock/             # 拆开这一封
│   │   ├── archive/            # 信匣
│   │   └── final/              # 终章 + 长按彩蛋
│   └── utils/
│       ├── format.ts           # {her} {me} {n} 等占位符
│       └── navigation.ts       # 流程跳转 / 覆盖层跳转 / 返回
├── types/global.d.ts           # 环境变量与静态资源声明
├── .env.development            # TARO_APP_API_BASE（默认留空）
├── .env.production
├── project.config.json         # 微信开发者工具项目配置
├── tsconfig.json
├── babel.config.js
└── package.json
```

分层约定：

- **页面**只负责流程编排与组合组件，不直接写业务文案。
- **内容配置**是唯一文案来源；后端接入后可由 `/api/content` 整份下发。
- **状态层**只认 `ProgressState`，存储与远端同步都在 hook 内完成。
- **接口层**失败只降级不抛到页面，保证离线可读。

---

## 3. 运行与构建

环境要求：Node.js ≥ 18、pnpm。

依赖统一装在仓库根目录（`pnpm-workspace.yaml` 已声明 `apps/*`），**交付包内不含 `node_modules`**。

```bash
# 仓库根目录
pnpm install

# H5 开发（Taro dev server，默认 http://localhost:10086）
cd apps/client
pnpm dev:h5

# 微信小程序开发（产物 dist/weapp，用微信开发者工具导入 apps/client）
pnpm dev:weapp

# 生产构建
pnpm build:h5      # 产物 apps/client/dist/h5
pnpm build:weapp   # 产物 apps/client/dist/weapp

# 类型检查
pnpm typecheck
```

微信开发者工具：

1. 导入目录选择 `apps/client`（`project.config.json` 已指向 `dist/weapp/`）。
2. 先执行 `pnpm build:weapp` 或 `pnpm dev:weapp`。
3. 默认使用 `touristappid`，联调 / 发布前替换为自己的 AppID。

H5 产物是纯静态文件，可直接部署到任意静态托管；`publicPath` 为 `/`，如需子路径部署改 `config/index.ts` 的 `h5.publicPath`。

---

## 4. 内容配置

文件：`src/content/letter.ts`，对应原型的 `CONFIG`：

- `meta`：标题、她与我的署名（替换 `{her}` / `{me}`）。
- `flow`：屏幕流程与路由，`order` 描述主流程，`routes` 供页面跳转。
- `intro`：开场印章、三行引导语、开始/继续/重来按钮、提示文案。
- `ui`：页面固定文案（关卡标签、键盘文案、信匣、终章按钮等）。
- `copy`：密码错误、问答错误、提示用尽的兜底文案。
- `chapters[]`：五个关卡，按 `kind` 区分：
  - `lock`：`pin` 数字密码，长度决定输入位数；
  - `quiz`：`questions[]`，`answer` 为正确选项下标；
  - `jigsaw`：九宫格占位，可选 `imageUrl`，**没有复制原型的 434KB Base64 素材**。
- `finalLetter`：终章正文，支持 `{her}` / `{me}`。
- `egg`：长按星星后的彩蛋正文、提示与关闭文案。

新增关卡只需在 `chapters` 里加一项；新增屏幕需要同时在 `flow.routes`、`app.config.ts` 的 `pages` 中登记页面路由。

远端内容结构不合法时会自动回退本地配置，校验逻辑见 `src/content/index.ts`。

---

## 5. 后端接口约定

通过 `.env.development` / `.env.production` 的 `TARO_APP_API_BASE` 开启（留空 = 纯本地模式，不发请求）：

```bash
TARO_APP_API_BASE=https://api.example.com
```

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 探活，返回 `{ status: "ok", version?, time? }` |
| GET | `/api/content` | 返回 `LetterContent`（结构同 `src/content/types.ts`，含 `version`） |
| GET | `/api/progress` | 返回 `ProgressState`；无存档可返回 204 |
| PUT | `/api/progress` | 全量覆盖进度，Body 为 `ProgressState`，2xx 即成功 |

兜底策略：

- 内容：`/api/content` 超时、非 2xx 或结构校验失败 → 使用 `src/content/letter.ts`。
- 进度：启动时先读本地，再异步拉远端；仅当远端 `updatedAt` 更新时覆盖本地。
- 进度写入：先写本地，再后台 `PUT`；失败仅告警，不阻塞阅读。
- 请求超时默认 4s（health 2s）。

注意：

- H5 跨域需要后端允许 CORS；小程序需在微信后台配置 request 合法域名。
- 小程序发布前需把 `urlCheck` 与合法域名配置好，否则真机会拦截请求。
- 进度接口目前无用户身份，多端同步前需要补 `uid` / 登录态（见扩展点）。

---

## 6. 存档与降级

- 存储键：`letter_client_v1_progress`（与原 `letter` 的 `onlyforher_v1_state` 相互独立）。
- 存档结构带 `version`，所有字段读入时归一化：损坏、缺字段、非法章节 id 都会被丢弃并按新进度处理，不会白屏。
- 顺序约束：只能进入已完成上一章之后的关卡，直接改 URL 会被重定向。
- 减少动效：主题 mixin 提供 `prefers-reduced-motion` 降级；H5 与小程序均生效于支持的 WebView。
- H5 模板保留 `noindex,nofollow`，与仓库原有隐私取向一致；未改动原 `robots.txt`。

---

## 7. 已验证命令与页面

在本机实际执行并通过：

```bash
pnpm install                 # 安装 1210 个包，成功
cd apps/client && pnpm dev:h5      # dev server 启动，http://localhost:10086 返回 200
cd apps/client && pnpm typecheck   # tsc --noEmit，0 error
cd apps/client && pnpm build:h5    # 成功，产物 dist/h5
cd apps/client && pnpm build:weapp # 成功，产物 dist/weapp
```

H5 生产产物另外用 `python3 -m http.server` 起了静态服务，在浏览器里按手机视口走查。

浏览器（H5 产物 + 本地静态服务）走查通过：

- 开场：标题、三行引导语、开始按钮。
- 第 1 关数字密码锁：输入 `1017` → 拆信页显示 `Congratulations~ ...`。
- 第 2 关问答：两题作答 → 显示 `Aowu~~ ...`。
- 第 3 关拼图占位：九宫格 + 「完成拼图（占位）」→ 显示 `Admit it~ ...`。
- 信匣：列出已收下的信；终章：落款、回看信匣、重新拆信、长按彩蛋提示。

未在微信开发者工具与真机上跑过（环境无 IDE），但 `dist/weapp` 已产出完整的 `app.json`、页面 `.wxml/.wxss/.js` 与 `project.config.json`。

---

## 8. 已知限制

1. 拼图关是占位交互（无拖动交换、无底图）；接入真实图片时只配 `imageUrl`，不要把大体积 Base64 塞回仓库。
2. 终章为静态展示，未实现逐字打字、星空 Canvas、合成音效与静音开关。
3. 长按彩蛋使用 Taro `onLongPress`，H5 桌面端需触屏模拟才能触发。
4. 后端接口层已就绪，但未接真实服务联调；默认离线兜底路径已验证。
5. 无自动化测试与 CI，仍需人工走「开场 → 五关 → 终章 → 彩蛋 → 刷新续读」。

---

## 9. 后续扩展点

- **真实拼图**：在 `JigsawPuzzle` 内实现九宫格拖动交换，素材走 `imageUrl` / CDN。
- **动效与声音**：星空 Canvas、爱心粒子、WebAudio 合成音，按 `prefers-reduced-motion` 降级。
- **内容后台**：`/api/content` 接 CMS，利用 `version` 做客户端缓存与灰度。
- **账号体系**：为 `/api/progress` 增加 `uid` / 登录态，实现跨端续读。
- **分享与订阅**：小程序分享卡片、订阅消息提醒「该拆下一封了」。
- **测试**：为 `store/progress.ts` 与 `content/index.ts` 的兜底逻辑补单元测试。

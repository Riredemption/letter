# AI 剧本杀 · 系统技术规格说明书（SSTS）

| 项目 | 内容 |
| --- | --- |
| 文档名称 | AI 引导的个性化剧本杀 · 系统技术规格 / 开发设计说明书 |
| 文档版本 | v1.0 |
| 编写日期 | 2026-12-17 |
| 文档状态 | 设计基线（供开发落地） |
| 代码基线 | `apps/server` v0.2.0（Node ≥ 22.18，零运行时依赖） |
| 适用端 | 微信小程序 + H5（Taro 4.3.3 + React 18 + TypeScript） |
| 主要读者 | 前端工程师、后端工程师、测试工程师、运维/发布负责人 |

> 阅读约定：文中每一项能力都标注 **已实现 / 待改进 / 规划**。
> - **已实现**：`apps/server` v0.2.0 代码中已有，并通过冒烟测试。
> - **待改进**：已有可用实现，但与本文件的目标设计存在差异，需要改造；差异处以本文件的「目标设计」为准。
> - **规划**：当前代码中不存在，需要新开发。

**目录**

1. [范围、读者与术语](#1-范围读者与术语)
2. [总体架构](#2-总体架构)
3. [客户端设计](#3-客户端设计)
4. [服务端模块设计](#4-服务端模块设计)
5. [接口规格](#5-接口规格)
6. [数据模型与加密](#6-数据模型与加密)
7. [安全与合规](#7-安全与合规)
8. [部署与运维](#8-部署与运维)
9. [测试策略](#9-测试策略)
10. [风险与待定项](#10-风险与待定项)
11. [里程碑](#11-里程碑)
12. [附录 A 能力状态汇总](#附录-a-能力状态汇总) / [附录 B 变更记录](#附录-b-变更记录)

---

## 1. 范围、读者与术语

### 1.1 产品概述

一款由 AI 主持人引导的个性化剧本杀小游戏。玩家指定题材与风格后，服务端生成一份可离线游玩的剧本包；玩家在客户端完成阅读、搜证、推理与复盘，AI 主持人负责开场、旁白、规则引导、NPC 扮演、节奏控制、分级提示与终局复盘。

核心红线：

1. **不剧透**：AI 主持人在任何阶段都不得提前说出凶手、动机、关键线索或真相。
2. **不替玩家推理**：提示只能缩小思考范围或指出可复查的线索，不得直接给出结论。
3. **离线可玩**：剧本生成完成后，除「自由提问」外，阅读、搜证、推理、复盘均不依赖网络。

### 1.2 本期范围

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| 形态 | 单人局，AI 扮演 3 名 NPC，玩家 1 人 | 规划 |
| 剧本 | 「剧本包 + 本地状态机」，剧本包一次生成、可缓存、可离线 | 规划 |
| 轻联网 | 仅两处联网：① 开局生成剧本；② 自由提问 | 规划 |
| 账号 | 手机号 + 短信验证码注册登录；角色 `member` / `admin` | 已实现 |
| 额度 | 登录用户每日 5 局，北京时间 00:00 重置，管理员豁免 | 已实现 |
| 进度 | 登录用户云端进度；匿名设备进度 + 登录后合并 | 待改进 |
| 多人 | 2–4 人好友房仅做结构与接口预留，不实现匹配、同步与房间状态 | 规划 |
| 管理 | 用户列表；角色指定；封禁、审计、内容运营 | 部分已实现 |
| 平台 | 微信小程序 + H5，同一套 Taro 代码 | 规划 |

明确不在本期范围：支付与订阅、真人语音、实时语音房、UGC 剧本市场、跨账号社交关系、直播/观战。

### 1.3 读者与用法

| 读者 | 重点关注章节 |
| --- | --- |
| 前端工程师 | 第 2、3、5 章（架构边界、状态机、接口契约） |
| 后端工程师 | 第 4、5、6、7 章（模块、接口、数据、安全） |
| 测试工程师 | 第 5.8 节错误码、第 9 章测试策略 |
| 运维 / 发布 | 第 8 章部署与运维、第 9.7 节质量门禁 |
| 产品 / 合规 | 第 1.2 节范围、第 7 章安全与合规、第 10 章风险 |

### 1.4 状态标注与冲突处理

- 代码现状与本文冲突时，**以本文的目标设计为准**，并在「2.6 代码基线与目标差异」中列出改造项。
- 标注为「待改进」的接口，其现有调用方需要同步改造；破坏性变更在第 5.10 节给出迁移窗口。
- 标注为「规划」的内容只定义契约与边界，不代表已排期。

### 1.5 术语表

| 术语 | 含义 |
| --- | --- |
| 剧本包（Script Pack） | 一次生成、结构化描述整局剧本的 JSON：元信息、角色、幕/章、线索、真相、AI 策略 |
| 本地状态机 | 客户端驱动游戏流程的状态机，剧本包为其数据输入，进度可持久化后续读 |
| 轻联网 | 仅在开局生成与自由提问时访问服务端，其余环节完全离线 |
| AI 主持人（GM） | 负责开场、旁白、规则、NPC 扮演、节奏、提示、复盘的模型编排角色 |
| NPC | 由 AI 扮演的剧中角色，MVP 固定 3 名 |
| 自然日 | 按 `Asia/Shanghai`（固定 +08:00）计算的 00:00–24:00 |
| 匿名设备 | 未登录时以 `X-Device-Id` 标识的客户端实例 |
| 不透明令牌 | 随机串，服务端只存哈希，通过查库校验，非 JWT |
| Repository | 数据访问接口；同一接口可有 SQLite / 内存 / Postgres 多种实现 |
| 乐观锁 | 通过 `revision` 或 `baseRevision` 检测并发写冲突 |
| 幂等键 | 客户端生成的唯一键，保证重试不会重复扣额或重复建局 |

---

## 2. 总体架构

### 2.1 架构原则

1. **离线优先**：剧本包生成后落到本地，网络中断不影响主线推进；服务端不可用时至少可试玩第一幕。
2. **薄服务端、厚客户端**：游戏流程由客户端状态机驱动，服务端只负责身份、额度、内容与云端存档，避免每步交互都联网。
3. **契约先行**：客户端与服务端只通过第 5 章的接口契约耦合；AI 能力封装在服务端，模型与供应商可替换。
4. **可替换数据层**：业务代码只依赖 repository 接口；本地 SQLite、测试内存、生产 Postgres 可切换。
5. **敏感数据最小化**：手机号加密落库、验证码与令牌只存哈希、日志键级脱敏；私密文案与真实照片不进公开仓库。

### 2.2 逻辑分层

| 层 | 职责 | 现状 |
| --- | --- | --- |
| 客户端表现层 | Taro 页面、组件、主题、无障碍与安全区适配 | 规划 |
| 客户端领域层 | 本地状态机、剧本包解析、离线存储、同步队列 | 规划 |
| 接入层 | `node:http` 路由、CORS、请求体限制、请求 ID、访问日志 | 已实现 |
| 控制层 | 参数解析、鉴权守卫、响应组装 | 已实现 |
| 服务层 | 认证、会话、额度、内容、进度、管理、AI 编排 | 前六项已实现，AI 规划 |
| 数据访问层 | 5 个 repository 接口 + SQLite / 内存实现 | 已实现 |
| 存储 | SQLite（本地）、Postgres（生产，规划）、进程内 Map（测试） | 部分已实现 |
| 外部服务 | 短信供应商（待定）、大模型供应商（待定） | 规划 |

### 2.3 运行时拓扑

```text
微信小程序 / H5（Taro）
        │  HTTPS + JSON（Bearer / X-Device-Id）
        ▼
  反向代理 / 网关（TLS、限流、请求 ID）
        ▼
  apps/server 单实例或多实例（无状态）
    ├── 认证 / 会话 / 额度 / 进度 / 内容
    ├── AI 编排（规划）──► 大模型供应商（规划）
    ├── 短信适配器 ──────► 短信供应商（待定）
    └── Repository ──────► SQLite（本地）/ Postgres（生产，规划）
```

- 服务进程本身无状态，会话与进度都在数据库；横向扩容的前提是替换为 Postgres（见 8.5）。
- 客户端不持有任何模型密钥或供应商凭证；所有 AI 调用经服务端代理。

### 2.4 轻联网边界

| 场景 | 是否联网 | 依赖接口 | 离线兜底 | 状态 |
| --- | --- | --- | --- | --- |
| 启动、读取本地剧本包 | 否 | — | 直接进入 | 规划 |
| 登录 / 刷新会话 | 是 | `/api/auth/*` | 保持匿名，试玩第一幕 | 已实现（接口）/ 规划（客户端降级） |
| 开局生成剧本 | 是，且必须 | `POST /api/game/scripts`（规划） | 使用内置示例剧本包 | 规划 |
| 扣减每日额度 | 是，随开局 | `POST /api/quota/consume` | 不扣减则不允许开局（登录用户） | 已实现 |
| 章节阅读、搜证 | 否 | — | 完全本地 | 规划 |
| 推理、作答、判定 | 否 | — | 完全本地（答案在剧本包内） | 规划 |
| 自由提问 | 是 | `POST /api/game/ask`（规划） | 回退到本地提示树 | 规划 |
| 保存进度 | 可延迟 | `PUT /api/progress` | 先写本地，联网后补传 | 已实现（接口）/ 待改进（匿名） |
| 终局复盘 | 否 | — | 本地按真相字段生成 | 规划 |
| 对局记录上报 | 可延迟 | `POST /api/game/records`（规划） | 本地排队，失败丢弃或重试 | 规划 |

边界规则：

- 只有「生成剧本」是开局的硬依赖；失败时不得扣额度，或扣了必须退回（见 4.4）。
- 「自由提问」失败不阻塞主线，客户端提示「主持人暂时离线」并回退到离线提示。
- 所有离线写操作必须可在恢复网络后幂等重放。

### 2.5 关键数据流

**开局**

1. 客户端校验本地是否有可复用的剧本包（同题材/风格/版本）。
2. 无则调用 `POST /api/quota/consume` 扣减额度（登录用户）。
3. 调用 `POST /api/game/scripts` 生成剧本包，携带幂等键。
4. 服务端校验额度凭证、调用模型、做结构与安全校验，返回剧本包。
5. 客户端落盘剧本包与初始进度，进入 `prologue`。

**阅读与搜证**

1. 状态机读取剧本包当前幕，渲染旁白、场景、NPC 对话与可搜证点位。
2. 搜证结果只写本地进度；不请求服务端。
3. 退出或切后台时写本地存档，联网时异步同步云端。

**自由提问**

1. 客户端携带 `scriptId`、当前幕、已获线索、问题调用 `POST /api/game/ask`。
2. 服务端拼装受控上下文（隐藏真相字段），调用模型，做剧透检测后返回。
3. 客户端把问答写入本地对话记录，不影响主线状态。

**结算与复盘**

1. 客户端本地判定答案，生成结局与评分。
2. 展示复盘：真相、动机、手法、关键线索回放。
3. 可选上报对局记录（时长、章节、是否通关），用于运营统计。

**登录后同步**

1. 登录成功后客户端上报匿名设备进度。
2. 服务端合并匿名进度与账号进度，返回合并结果与新 `revision`。
3. 客户端以服务端结果覆盖本地，并清理匿名态标记。

### 2.6 代码基线与目标差异

| 能力 | 代码现状（v0.2.0） | 目标设计 | 标注 |
| --- | --- | --- | --- |
| 进度归属 | 仅 `user_id`，`/api/progress` 强制 Bearer | 支持 `X-Device-Id` 匿名进度，登录后合并 | 待改进 |
| 会话 | 单个不透明 token，30 天滑动续期 | access + refresh 双令牌，refresh 轮换、可吊销 | 待改进 |
| 设备上限 | 无 | 同账号最多 3 台设备在线，超出踢最旧 | 待改进 |
| CORS | 默认 `*` | 开发可 `*`，生产必须白名单，禁止 `*` + 凭证 | 待改进 |
| 数据库 | SQLite / 内存 | 新增 Postgres 生产驱动；MySQL 仅给 DDL | 规划 |
| 短信 | `dev` 打印验证码，`provider` 返回 503 | 接真实供应商，保留适配器与配置位 | 待改进 |
| 注销 | 立即硬删除 | 15 天冷静期，期内可撤销，到期清除 | 待改进 |
| 对局记录 | 无 | 保留 180 天，支持导出与到期清理 | 规划 |
| AI 能力 | 无 | 剧本生成、自由提问、复盘编排 | 规划 |
| 未成年保护 | 无 | 年龄声明、时长与内容分级 | 规划 |
| 好友房 | 无 | 仅表结构与接口占位 | 规划 |

---

## 3. 客户端设计

### 3.1 技术栈与约束

| 项 | 选择 | 说明 |
| --- | --- | --- |
| 框架 | Taro 4.3.3 + React 18 + TypeScript | 一套代码编译到微信小程序与 H5 |
| 状态管理 | 轻量 store（Zustand 或 Context + reducer） | 避免引入重量级框架；核心是显式状态机 |
| 本地存储 | 小程序 `Taro.setStorageSync` / H5 `localStorage` | 统一封装为 `storage` 适配器 |
| 网络 | `Taro.request` | 统一拦截器：注入令牌、超时、重试、错误码映射 |
| 样式 | CSS 变量 + 安全区 | 竖屏优先，兼容刘海屏与暗色模式 |

约束：

- 客户端不保存模型密钥、供应商凭证或服务端密钥。
- 不在本地存储手机号明文；只保存掩码后的展示值与令牌。
- 剧本包与进度都带 `schemaVersion`，升级时按版本迁移或丢弃重建。

### 3.2 页面与路由

| 页面 | 路径 | 职责 | 关键状态 |
| --- | --- | --- | --- |
| 启动页 | `pages/boot/index` | 读取本地会话、恢复未完成对局 | `boot` |
| 登录页 | `pages/auth/index` | 手机号、验证码、倒计时、协议勾选 | `auth` |
| 大厅 | `pages/lobby/index` | 题材/风格/难度选择、今日额度、继续游戏 | `lobby` |
| 生成中 | `pages/generating/index` | 生成进度、失败重试、取消 | `generating` |
| 章节 | `pages/chapter/index` | 阅读、NPC 对话、搜证入口、自由提问 | `chapter` |
| 搜证 | `pages/search/index` | 场景点位、线索卡、线索夹 | `search` |
| 推理 | `pages/reasoning/index` | 答题、指认、提交判定 | `reasoning` |
| 复盘 | `pages/review/index` | 真相、评分、线索回放、分享 | `review` |
| 信匣 | `pages/archive/index` | 历史对局、剧本包管理、续读 | `archive` |
| 我的 | `pages/me/index` | 账号、额度、设备、注销 | `me` |

页面不直接发请求；通过领域层的用例函数（`startGame`、`submitAnswer`、`askGm`、`syncProgress`）与状态机交互。

### 3.3 本地状态机

**状态定义**

| 状态 | 含义 | 允许的下一状态 |
| --- | --- | --- |
| `boot` | 启动、读本地会话与存档 | `auth`、`lobby`、`chapter` |
| `auth` | 未登录或登录中 | `lobby`、`boot` |
| `lobby` | 选题材、看额度、继续游戏 | `generating`、`chapter`、`archive` |
| `generating` | 生成剧本包 | `prologue`、`lobby`（失败） |
| `prologue` | AI 开场、规则说明 | `chapter` |
| `chapter` | 章节阅读与 NPC 对话 | `search`、`reasoning`、`review` |
| `search` | 搜证 | `chapter` |
| `reasoning` | 作答或指认 | `chapter`（答错）、`chapter`（下一幕）、`review` |
| `review` | 复盘 | `archive`、`lobby` |
| `archive` | 历史与续读 | `lobby`、`chapter` |
| `me` | 账号与设置 | `lobby` |

**事件与迁移**

| 事件 | 来源 | 迁移 | 副作用 |
| --- | --- | --- | --- |
| `BOOT_OK` | 启动 | `boot → lobby` 或 `boot → chapter` | 恢复未完成对局 |
| `NEED_LOGIN` | 启动 | `boot → auth` | 无 |
| `SKIP_LOGIN` | 登录页 | `auth → lobby` | 标记匿名，仅可试玩第一幕 |
| `LOGIN_OK` | 登录 | `auth → lobby` | 合并匿名进度，刷新额度 |
| `START_GAME` | 大厅 | `lobby → generating` | 扣额度、生成幂等键 |
| `SCRIPT_READY` | 生成成功 | `generating → prologue` | 落盘剧本包与初始进度 |
| `SCRIPT_FAILED` | 生成失败 | `generating → lobby` | 释放/退回额度凭证 |
| `PROLOGUE_DONE` | 开场结束 | `prologue → chapter` | 记录起始时间 |
| `OPEN_SEARCH` | 章节 | `chapter → search` | 无 |
| `CLUE_FOUND` | 搜证 | `search` 内部 | 写本地进度 |
| `SUBMIT_ANSWER` | 推理 | `reasoning` 内部 | 本地判定，不联网 |
| `ANSWER_WRONG` | 判定失败 | `reasoning → chapter` | 提示次数 +1 |
| `ANSWER_RIGHT` | 判定成功 | `reasoning → chapter` | `solved` 增加当前幕 |
| `FINALE_REACHED` | 最后一幕完成 | `chapter → review` | 生成本地复盘 |
| `REVIEW_DONE` | 复盘 | `review → archive` | 上报对局记录（可选） |
| `RESUME` | 信匣 | `archive → chapter` | 按存档恢复 |
| `EXIT_GAME` | 任意对局态 | `chapter/review → lobby` | 保存进度并提示可续读 |

规则：

- 状态机是**唯一**的流程权威，页面只渲染当前状态与事件按钮。
- 迁移必须写入本地存档（含 `updatedAt`），崩溃后可恢复到最近一次稳定状态。
- 未知事件不改变状态，记录诊断日志；不因非法事件跳关。
- 状态机不依赖网络；网络失败只影响 `generating` 与自由提问。

### 3.4 剧本包模型

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `scriptId` | string | 是 | 服务端生成的唯一 ID |
| `schemaVersion` | number | 是 | 剧本包结构版本，用于兼容 |
| `meta` | object | 是 | 标题、题材、风格、难度、预计时长、内容分级 |
| `cast` | array | 是 | 3 名 NPC 的姓名、身份、性格、公开目标、秘密 |
| `acts` | array | 是 | 幕/章：旁白、场景、可搜证点位、线索、判定题、过场 |
| `clues` | array | 是 | 线索 id、名称、描述、指向、是否关键 |
| `truth` | object | 是 | 凶手、动机、手法、时间线、关键线索集合 |
| `aiPolicy` | object | 是 | 可剧透字段白名单、提示层级、禁用话题、NPC 语气 |
| `assets` | object | 否 | 封面、场景图 URL；MVP 允许为空并用占位图 |

客户端约束：

- `truth` 只用于本地判定与复盘，不得出现在 NPC 对话或 AI 请求上下文中。
- 剧本包校验失败（缺字段、acts 为空、cast 不足 3 人）时拒绝开局并回到 `lobby`。
- 同一 `scriptId` 重开时复用剧本包，但进度重置；「换个故事」才重新生成。

### 3.5 离线存储

| 键 | 内容 | 生命周期 | 说明 |
| --- | --- | --- | --- |
| `auth.accessToken` | 访问令牌 | 短期，过期即清 | 仅内存优先，必要时持久化 |
| `auth.refreshToken` | 刷新令牌 | 30 天 | 目标设计；当前为单 token |
| `auth.user` | 用户摘要（id、昵称、掩码手机号、角色） | 随登录态 | 不含手机号明文 |
| `device.id` | 匿名设备 ID | 首次启动生成，长期 | 登录后仍保留，用于合并 |
| `game.current` | 当前对局指针（scriptId、状态、章节） | 对局期间 | 用于续读 |
| `game.progress.<scriptId>` | 本地进度（章节、线索、答题、拼图、静音） | 对局结束 + 30 天 | 与服务端 `state` 同构 |
| `script.<scriptId>` | 剧本包 | 30 天或手动清理 | 大对象，注意容量 |
| `quota.snapshot` | 额度展示快照 | 每次刷新覆盖 | 仅展示，服务端为准 |
| `sync.queue` | 待同步进度与对局记录 | 成功后删除 | 幂等重放 |

容量策略：

- 小程序单 key 上限约 1 MB、总上限约 10 MB，剧本包须控制在 200 KB 以内；超限时优先清理最旧的剧本包。
- 图片走 CDN，不内联 Base64；这与 `letter` 原型把 434 KB Base64 内联在 HTML 的做法不同，客户端不复用该方式。
- 退出登录只清 `auth.*`，保留 `device.id` 与本地剧本包，避免重复下载。

### 3.6 登录、多端与同步

| 场景 | 目标行为 | 状态 |
| --- | --- | --- |
| 未登录试玩 | 只开放第一幕，进度按 `X-Device-Id` 存服务端 | 待改进 |
| 登录后合并 | 匿名进度与账号进度合并，返回新 revision | 待改进 |
| 多端共享额度 | 额度按 `user_id` 计算，任何端扣减都生效 | 已实现（服务端） |
| 3 台设备上限 | 第 4 台登录时踢掉最久未使用的会话 | 待改进 |
| 令牌过期 | 401 后自动用 refresh 换新；refresh 失效则回登录页 | 待改进 |
| 离线续玩 | 无网络时按本地进度继续，联网后补传 | 规划 |

**进度合并规则（目标设计）**

1. 以「当前章节更靠后」为主版本；章节相同则比较 `updatedAt`。
2. `solved` 取并集，避免用户丢失已通关记录。
3. 拼图快照取 `updatedAt` 较新的一份，不混合两块拼图。
4. 合并结果 `revision = max(匿名, 账号) + 1`，写入账号进度，匿名记录标记为已合并。
5. 合并过程写审计日志（只记 ID 与 revision，不记内容）。

### 3.7 弱网、幂等与降级

| 场景 | 策略 |
| --- | --- |
| 请求超时 | 连接 5 s、总时长 15 s；生成剧本放宽到 60 s |
| 重试 | 仅对幂等请求重试（GET、带幂等键的开局、PUT 进度） |
| 重复扣额 | 开局请求携带 `Idempotency-Key`，服务端 24 h 内去重 |
| 生成失败 | 不进入对局；已扣额度按同一幂等键退回或发放补偿券 |
| 自由提问失败 | 提示「主持人暂时离线」，回退到本地提示，不扣次数 |
| 服务端 5xx | 指数退避 2 次；仍失败则按离线策略处理 |
| 登录态失效 | 先 refresh，再失败才跳登录；不打断正在阅读的章节 |

### 3.8 AI 交互约束（客户端侧）

- 自由提问输入框限制 200 字，过滤手机号、链接等敏感内容后再发送。
- 主持人回复流式展示时，先做「剧透关键词」本地兜底过滤，命中则替换为安全话术。
- 提示分 3 级：方向提示 → 线索提示 → 排除法提示；不提供直接答案。
- 每局自由提问建议上限 20 次（可配置），超出后提示专注推理。
- 所有 AI 文案标注「AI 生成」，与真人作者内容区分。

### 3.9 埋点与隐私

| 事件 | 字段 | 用途 |
| --- | --- | --- |
| `game_start` | 题材、风格、难度、是否登录 | 开局漏斗 |
| `script_ready` | 生成耗时、是否降级 | 可用性与成本 |
| `chapter_complete` | 章节、耗时、提示次数 | 难度平衡 |
| `ask_gm` | 轮次、是否被拦截 | 内容安全 |
| `game_finish` | 是否通关、总时长、评分 | 留存与复盘 |

埋点不含手机号、令牌、自由提问原文；文本类数据如需分析，先脱敏再入库。

---

## 4. 服务端模块设计

### 4.1 分层与目录（已实现）

```text
apps/server/src
├── main.ts                 进程入口：配置校验、监听、优雅退出
├── app.ts                  依赖装配与请求主流程
├── config/                 环境变量读取与校验
├── security/               AES-256-GCM、HMAC、令牌生成
├── http/                   路由、鉴权、守卫、CORS、请求体、响应
├── routes/                 路径与方法声明
├── controllers/            参数解析与响应组装
├── services/               业务编排（auth / quota / progress / content / sms）
├── repositories/           接口 + sqlite/ + memory/
├── domain/                 模型与校验
├── errors/                 AppError 与统一错误出口
└── utils/                  日志、时钟、ID
```

调用方向固定为 `routes → controllers → services → repositories`；`domain` 被上层依赖，`http`、`errors`、`utils` 为横切能力。禁止 controller 直接访问 repository。

### 4.2 认证模块（已实现）

| 能力 | 设计 | 状态 |
| --- | --- | --- |
| 发送验证码 | 手机号规范化 → 频控 → 生成 6 位码 → 存哈希 → 调短信适配器 | 已实现 |
| 校验登录 | 查最新未消费验证码 → 比对哈希 → 错误计数 → 首次建号 → 签发会话 | 已实现 |
| 手机号规范化 | 去空格/连字符，校验中国大陆 11 位手机号 | 已实现 |
| 角色 | 默认 `member`；`ADMIN_PHONES` 命中即 `admin`；`set-role` 脚本可改 | 已实现 |
| 注销 | 删除用户及其进度、额度、会话、验证码 | 已实现（立即删除） |
| 注销冷静期 | 15 天内可撤销，到期物理删除 | 待改进 |
| 第三方登录 | 微信 `code2Session` 绑定手机号 | 规划 |

业务规则：

- 同一手机号同一时刻只有最新一条验证码有效，发新码作废旧码。
- 验证码一次性消费；错误次数达到 `CODE_MAX_ATTEMPTS` 后该码失效。
- 注册即登录，无密码体系；同一手机号重复登录复用同一 `user_id`。
- `ADMIN_PHONES` 只影响登录时的角色同步；移除白名单不会自动降级，需用脚本显式改。

### 4.3 会话模块（现状 + 目标）

**现状（已实现）**

- 32 字节随机不透明 token，响应返回明文一次，库中只存 `SHA-256`。
- 默认 30 天有效；请求间隔超过 1 小时则滑动续期，写入有节流。
- `logout` 吊销当前会话；`DELETE /api/me` 吊销全部会话。
- 无 refresh token，无法只吊销某一个设备。

**目标设计（待改进）**

| 项 | 设计 |
| --- | --- |
| access token | 不透明随机串，TTL 2 小时，仅存哈希；每次请求查库或查缓存 |
| refresh token | 不透明随机串，TTL 30 天，绑定 `deviceId`，只存哈希 |
| 轮换 | 每次 refresh 生成新 refresh，旧 token 立即失效（`rotated_at`） |
| 重用检测 | 已轮换的 refresh 再次出现，判定为泄露，吊销整个会话族 |
| 设备上限 | 同一 `user_id` 最多 3 个活跃会话；第 4 个登录时吊销最久未使用者 |
| 吊销 | 单设备登出、全部登出、注销、风控封禁均可吊销 |
| 存储 | 扩展现有 `sessions` 表（`device_id`、`refresh_hash`、`refresh_expires_at`、`rotated_at`、`family_id`） |

「在线设备」定义为「refresh token 未过期且未被吊销」的会话数；不使用心跳，避免长连接成本。

### 4.4 额度模块（已实现）

| 项 | 设计 | 状态 |
| --- | --- | --- |
| 计次键 | `(user_id, quota_date)`，`quota_date` 为 `Asia/Shanghai` 的 `YYYY-MM-DD` | 已实现 |
| 上限 | `DAILY_QUOTA_LIMIT`，默认 5 | 已实现 |
| 重置 | 次日 00:00（+08:00），接口返回 `resetAt` | 已实现 |
| 扣减 | 单条 SQL 条件自增，`used < limit` 才更新，返回 0 行即超限 | 已实现 |
| 并发 | 依赖数据库原子写，10 并发只成功 5 次（已冒烟验证） | 已实现 |
| 管理员豁免 | `ADMIN_UNLIMITED=true` 时不写用量，返回 `unlimited: true` | 已实现 |
| 多端共享 | 额度按 `user_id`，任意端扣减一致 | 已实现 |
| 幂等扣减 | `Idempotency-Key` 去重，避免重试双扣 | 规划 |
| 失败退款 | 剧本生成失败时退回本次额度 | 规划 |
| 额度来源 | 免费额度 + 后续付费/兑换券 | 规划 |

扣减语义：

1. 扣减发生在「确认开局」时，而不是进入大厅或预览时。
2. 扣减成功即视为消费；生成失败必须走退款或补偿，不允许用户白白损失次数。
3. 管理员豁免不记录用量，因此运营报表需单独标记 `unlimited`，不能把管理员算进消耗。

### 4.5 内容模块（已实现）

| 项 | 设计 | 状态 |
| --- | --- | --- |
| 静态内容下发 | `GET /api/content` 返回章节、题目、文案、终章、彩蛋 | 已实现 |
| 内容来源 | 内置默认内容，或 `CONTENT_FILE` 指向外部 JSON | 已实现 |
| 启动校验 | 章节 id 唯一、类型合法、密码 4–8 位、拼图 2–6 格 | 已实现 |
| 内容缓存 | 启动时加载并缓存，进程内只读 | 已实现 |
| 剧本包生成 | 按题材/风格生成个性化剧本 | 规划 |
| 内容版本 | 剧本包带 `schemaVersion` 与 `contentVersion` | 规划 |
| 运营后台 | 题材模板、敏感词、推荐位配置 | 规划 |

说明：`/api/content` 服务于 `letter` 原型式静态内容；AI 剧本走 `/api/game/scripts`，两者不混用。静态内容保留用于离线示例剧本与降级。

### 4.6 进度模块

**现状（已实现）**

- `GET/PUT /api/progress` 强制 Bearer，按 `user_id` 存取。
- `PUT` 全量覆盖，`revision` 自增；`baseRevision` 不匹配返回 `409`。
- `state` 结构：`chapter`、`solved[]`、`jigsaw`、`jigsawChapter`、`muted`。

**目标设计（待改进）**

| 项 | 设计 |
| --- | --- |
| 匿名进度 | 新增 `device_progress` 表，按 `X-Device-Id` 读写，无需登录 |
| 身份判定 | 有 Bearer 用账号进度；无 Bearer 但带 `X-Device-Id` 用设备进度；都没有返回 401 |
| 合并接口 | `POST /api/progress/merge`，携带设备 ID 与 `baseRevision`，幂等 |
| 合并策略 | 见 3.6 的进度合并规则 |
| 匿名保留 | 设备进度保留 90 天，之后清理 |
| 大小限制 | `state_json` ≤ 32 KB；超出返回 413 |
| 冲突 | 保留 `409 PROGRESS_CONFLICT`，客户端拉取最新后重放 |

### 4.7 管理模块

| 能力 | 接口 | 状态 |
| --- | --- | --- |
| 用户列表 | `GET /api/admin/users`（手机号仅掩码） | 已实现 |
| 角色指定 | `ADMIN_PHONES` 环境变量、`npm run set-role` | 已实现 |
| 用户详情 | `GET /api/admin/users/{id}` | 规划 |
| 封禁 / 解封 | `POST /api/admin/users/{id}/ban` | 规划 |
| 额度调整 | `POST /api/admin/users/{id}/quota` | 规划 |
| 审计日志 | 管理操作留痕，保留 180 天 | 规划 |
| 内容运营 | 题材模板、敏感词、推荐位 | 规划 |

管理接口统一走 `requireAdmin`；非管理员返回 `403 FORBIDDEN`。管理操作必须记录操作者、目标、动作、时间与结果，日志不含手机号明文。

### 4.8 AI 编排模块（规划）

| 子模块 | 职责 |
| --- | --- |
| 提示词编排 | 系统提示、剧本上下文、当前幕、已获线索、红线约束 |
| 上下文裁剪 | 只传必要字段；`truth`、其他角色秘密永不进入上下文 |
| 结构化输出 | 剧本生成走 JSON Schema 校验，失败重试或降级模板 |
| 剧透检测 | 输出后扫描凶手、动机、关键线索词，命中则重写或替换 |
| 内容安全 | 输入与输出双向审核，命中敏感内容返回安全话术 |
| 降级 | 模型超时/限流时返回模板剧本或本地提示 |
| 成本控制 | 按用户/全局配额、缓存同题材剧本、限制最大 token |
| 可观测 | 记录耗时、token、模型、是否降级；不记录完整私密文本 |

AI 接口契约见 5.7。模型与供应商待定（见第 10 章），服务端通过 `AiProvider` 接口隔离，换供应商只改适配器。

### 4.9 横切能力

| 能力 | 实现 | 状态 |
| --- | --- | --- |
| 请求 ID | 响应头 `X-Request-Id`，错误体回传 | 已实现 |
| 访问日志 | JSON Lines，记 method/path/status/duration/userId | 已实现 |
| 日志脱敏 | `authorization`、`token`、`phone`、`phoneEnc` 等键自动替换 | 已实现 |
| 统一错误 | `AppError` + 错误出口，堆栈只进日志 | 已实现 |
| 请求体限制 | 默认 64 KB，超限 413 | 已实现 |
| CORS | 预检、白名单、凭证开关 | 已实现（默认过宽，待改进） |
| 全局限流 | 按 IP / 用户 / 接口的令牌桶 | 规划 |
| 指标 | QPS、P95、错误率、额度拒绝率、AI 耗时 | 规划 |
| 链路追踪 | OpenTelemetry | 规划 |

### 4.10 事务与一致性边界

| 操作 | 事务范围 | 一致性要求 |
| --- | --- | --- |
| 验证码消费 + 建号 + 建会话 | 单事务 | 验证码只能成功一次 |
| 额度扣减 | 单语句原子写 | 并发不超上限 |
| 进度写入 | 单行更新 + revision 条件 | 不丢更新 |
| 注销 | 删除用户及关联数据 | 要么全删，要么保留 |
| 合并进度 | 读两端 + 写账号 + 标记设备 | 幂等，可重放 |
| 开局（扣额 + 生成） | 跨服务，最终一致 | 失败补偿，不双扣 |

跨服务操作不引入分布式事务，采用「本地事务 + 幂等键 + 补偿」；补偿失败进入人工处理队列。

### 4.11 好友房结构预留（规划）

MVP 不实现多人玩法，只预留数据与接口边界，避免后续改动破坏单人链路。

| 预留项 | 设计 |
| --- | --- |
| 数据表 | `rooms`（房间、房主、状态、人数上限）、`room_members`（成员、角色、准备状态） |
| 状态 | `created` / `ready` / `playing` / `finished` / `closed` |
| 接口 | `POST /api/rooms`、`POST /api/rooms/{id}/join`、`POST /api/rooms/{id}/leave`（仅契约占位） |
| 同步 | 房间内进度按 `room_id + seat` 存，不复用单人 `progress` |
| 隔离 | 单人接口不感知房间；房间功能通过独立路由与开关控制 |

---

## 5. 接口规格

### 5.1 通用约定

| 项 | 约定 |
| --- | --- |
| Base URL | `https://<host>/api` |
| 协议 | HTTPS，`Content-Type: application/json; charset=utf-8` |
| 字符集 | UTF-8 |
| 时间 | ISO 8601 UTC，如 `2026-12-17T16:00:00.000Z` |
| 成功响应 | `{ "data": ... }`；204 无响应体 |
| 错误响应 | `{ "error": { "code", "message", "requestId", "details"? } }` |
| 鉴权 | `Authorization: Bearer <accessToken>` |
| 匿名标识 | `X-Device-Id: <uuid>`（待改进） |
| 幂等 | `Idempotency-Key: <uuid>`（开局、扣额、合并） |
| 请求 ID | 响应头 `X-Request-Id`，客户端可回传 `X-Request-Id` 便于排障 |
| 缓存 | 所有业务响应 `Cache-Control: no-store` |
| 分页 | `limit`（默认 20，最大 100）+ `offset` |
| 版本 | 路径不带版本号；破坏性变更通过新路径或灰度窗口过渡 |

### 5.2 鉴权矩阵

| 接口 | 匿名 | member | admin | 备注 |
| --- | --- | --- | --- | --- |
| `GET /api/health` | 允许 | 允许 | 允许 | 公开 |
| `GET /api/content` | 允许 | 允许 | 允许 | 公开 |
| `POST /api/auth/send-code` | 允许 | 允许 | 允许 | 频控 |
| `POST /api/auth/verify` | 允许 | 允许 | 允许 | 频控 |
| `POST /api/auth/refresh` | 允许（凭 refresh） | 允许 | 允许 | 规划 |
| `POST /api/auth/logout` | 拒绝 401 | 允许 | 允许 | 吊销当前会话 |
| `GET /api/me` | 拒绝 401 | 允许 | 允许 | 仅本人 |
| `DELETE /api/me` | 拒绝 401 | 允许 | 允许 | 注销 |
| `GET /api/quota` | 拒绝 401 | 允许 | 允许 | 返回豁免标记 |
| `POST /api/quota/consume` | 拒绝 401 | 允许 | 允许 | 原子扣减 |
| `GET /api/progress` | 允许（X-Device-Id） | 允许 | 允许 | 待改进 |
| `PUT /api/progress` | 允许（X-Device-Id） | 允许 | 允许 | 待改进 |
| `POST /api/progress/merge` | 拒绝 401 | 允许 | 允许 | 规划 |
| `GET /api/admin/users` | 拒绝 401/403 | 拒绝 403 | 允许 | 管理 |
| `POST /api/game/scripts` | 仅试用模式 | 允许 | 允许 | 规划 |
| `POST /api/game/ask` | 拒绝 401 | 允许 | 允许 | 规划 |
| `POST /api/game/records` | 拒绝 401 | 允许 | 允许 | 规划 |

鉴权失败语义：缺少或无效凭证返回 `401 UNAUTHORIZED`；身份有效但角色不足返回 `403 FORBIDDEN`；不要用 404 掩盖权限问题（管理接口除外，可按需统一 404 防枚举）。

### 5.3 认证接口

| 方法 | 路径 | 鉴权 | 幂等 | 说明 | 状态 |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/send-code` | 公开 | 否 | 发送短信验证码 | 已实现 |
| POST | `/api/auth/verify` | 公开 | 否 | 校验验证码并登录/注册 | 已实现 |
| POST | `/api/auth/refresh` | refresh token | 是 | 刷新 access/refresh | 规划 |
| POST | `/api/auth/logout` | Bearer | 是 | 吊销当前会话 | 已实现 |
| GET | `/api/me` | Bearer | 是 | 当前用户信息 | 已实现 |
| DELETE | `/api/me` | Bearer | 否 | 注销账号 | 已实现（冷静期待改进） |
| GET | `/api/auth/sessions` | Bearer | 是 | 在线设备列表 | 规划 |
| DELETE | `/api/auth/sessions/{id}` | Bearer | 是 | 下线指定设备 | 规划 |

**POST /api/auth/send-code**

| 参数 | 位置 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- | --- |
| `phone` | body | string | 是 | 中国大陆 11 位手机号 |

| 响应字段 | 类型 | 说明 |
| --- | --- | --- |
| `expiresInSeconds` | number | 验证码有效期，默认 300 |
| `resendAfterSeconds` | number | 可重发倒计时，默认 60 |
| `devCode` | string | 仅开发模式返回，生产必须为空 |

| 错误码 | HTTP | 触发条件 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | 手机号格式错误 |
| `RATE_LIMITED` | 429 | 冷却中 / 手机号小时超限 / IP 小时超限，`details.scope` 区分 |
| `SMS_UNAVAILABLE` | 503 | 供应商不可用或未接入 |

**POST /api/auth/verify**

| 参数 | 位置 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- | --- |
| `phone` | body | string | 是 | 与发码手机号一致 |
| `code` | body | string | 是 | 6 位数字 |

| 响应字段 | 类型 | 说明 |
| --- | --- | --- |
| `accessToken` | string | 目标设计；现状为 `token` |
| `refreshToken` | string | 目标设计；现状无 |
| `expiresAt` | string | access token 过期时间 |
| `refreshExpiresAt` | string | refresh token 过期时间 |
| `isNewUser` | boolean | 是否首次注册 |
| `user` | object | `id`、`nickname`、`role`、`phoneMasked`、`createdAt`、`lastLoginAt` |

| 错误码 | HTTP | 触发条件 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | 参数缺失或格式错误 |
| `CODE_INVALID` | 400 | 验证码错误、已使用或不存在 |
| `CODE_EXPIRED` | 400 | 验证码过期 |
| `CODE_ATTEMPTS_EXCEEDED` | 429 | 错误次数达到上限 |
| `RATE_LIMITED` | 429 | 登录尝试过于频繁（目标设计） |

**POST /api/auth/refresh（规划）**

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `refreshToken` | body | string | 是 | 当前 refresh token |
| `deviceId` | body | string | 是 | 设备标识，必须与签发时一致 |

| 响应字段 | 类型 | 说明 |
| --- | --- | --- |
| `accessToken` | string | 新 access token |
| `refreshToken` | string | 轮换后的新 refresh token |
| `expiresAt` | string | access 过期时间 |
| `refreshExpiresAt` | string | refresh 过期时间 |

错误：`401 UNAUTHORIZED`（无效、已吊销、重用）、`401 SESSION_EXPIRED`（过期）、`403 FORBIDDEN`（设备不匹配）。

**GET /api/me**

| 响应字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 用户 ID |
| `nickname` | string \| null | 昵称 |
| `role` | `member` \| `admin` | 角色 |
| `phoneMasked` | string | 形如 `138****0000`，绝不返回明文 |
| `createdAt` | string | 注册时间 |
| `lastLoginAt` | string | 最近登录时间 |
| `deletionScheduledAt` | string \| null | 冷静期到期时间（待改进） |

**DELETE /api/me**

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `confirm` | body | string | 是 | 固定值 `DELETE`，防误触 |
| `reason` | body | string | 否 | 注销原因，枚举 |

| 行为 | 现状 | 目标 |
| --- | --- | --- |
| 生效方式 | 立即删除 | 标记 `deletion_requested_at`，15 天后物理删除 |
| 期间登录 | 账号已不存在 | 自动撤销注销并恢复 |
| 数据处理 | 删除进度、额度、会话、验证码、用户行 | 同上，到期执行；对局记录去标识化保留至 180 天 |

**POST /api/auth/logout**

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `allDevices` | body | boolean | 否 | 为 true 时吊销全部会话，默认 false |

响应 `204`。重复登出按成功处理（幂等）。

### 5.4 额度接口

| 方法 | 路径 | 鉴权 | 说明 | 状态 |
| --- | --- | --- | --- | --- |
| GET | `/api/quota` | Bearer | 今日额度状态 | 已实现 |
| POST | `/api/quota/consume` | Bearer | 原子扣减一次 | 已实现 |

**响应字段（两者共用）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `limit` | number | 当日上限，默认 5 |
| `used` | number | 已用局数 |
| `remaining` | number | 剩余局数 |
| `resetAt` | string | 次日 00:00（+08:00）对应的 UTC 时间 |
| `date` | string | 额度自然日 `YYYY-MM-DD` |
| `unlimited` | boolean | 管理员豁免时为 true |
| `consumed` | boolean | 仅 consume 返回，成功即 true |

**请求参数（consume）**

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `Idempotency-Key` | header | string | 规划必填 | 同一键 24 h 内只扣一次 |
| `gameId` | body | string | 否 | 客户端生成的对局 ID，便于退款关联 |

**错误**

| 错误码 | HTTP | details | 说明 |
| --- | --- | --- | --- |
| `UNAUTHORIZED` | 401 | — | 未登录 |
| `DAILY_LIMIT_REACHED` | 429 | `limit`、`used`、`remaining`、`resetAt` | 当日额度用完，带 `Retry-After` |
| `VALIDATION_FAILED` | 400 | `field` | 参数错误 |

并发语义：扣减为单条条件更新；返回 0 行即超限。客户端收到 429 后不得自动重试，需展示重置时间。

### 5.5 进度接口

| 方法 | 路径 | 鉴权 | 说明 | 状态 |
| --- | --- | --- | --- | --- |
| GET | `/api/progress` | Bearer 或 X-Device-Id | 读取进度 | 已实现（仅 Bearer）/ 待改进 |
| PUT | `/api/progress` | Bearer 或 X-Device-Id | 全量覆盖 | 已实现（仅 Bearer）/ 待改进 |
| POST | `/api/progress/merge` | Bearer + X-Device-Id | 合并匿名进度 | 规划 |

**GET 响应**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | string \| null | 登录用户 ID；匿名为 null |
| `deviceId` | string \| null | 匿名设备 ID |
| `revision` | number | 版本号；无存档为 0 |
| `state` | object \| null | 进度状态 |
| `updatedAt` | string \| null | 最近更新时间 |

**PUT 请求**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `baseRevision` | number | 否 | 乐观锁；不匹配返回 409 |
| `state.chapter` | number | 是 | 当前章节 id |
| `state.solved` | number[] | 否 | 已通关章节，升序去重 |
| `state.jigsaw` | object \| null | 否 | `{ size: 2–6, order: number[] }` |
| `state.jigsawChapter` | number | 否 | 拼图所属章节，0 表示无 |
| `state.muted` | boolean | 否 | 静音偏好 |

**state 校验规则**

| 字段 | 规则 | 错误 |
| --- | --- | --- |
| `chapter` | 必须存在于当前内容章节 id | `VALIDATION_FAILED` |
| `solved` | 元素必须存在、去重、升序 | `VALIDATION_FAILED` |
| `jigsaw.size` | 2–6 整数 | `VALIDATION_FAILED` |
| `jigsaw.order` | 长度 `size²`，且为 `0..size²-1` 的排列 | `VALIDATION_FAILED` |
| 整体 | JSON ≤ 32 KB | `PAYLOAD_TOO_LARGE` |

**POST /api/progress/merge（规划）**

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `X-Device-Id` | header | string | 是 | 匿名设备 ID |
| `deviceRevision` | body | number | 是 | 客户端已知的设备进度版本 |
| `Idempotency-Key` | header | string | 是 | 防重复合并 |

响应返回合并后的进度与 `merged: true`；设备进度不存在时按账号进度返回 `merged: false`。

### 5.6 内容、健康与管理接口

| 方法 | 路径 | 鉴权 | 说明 | 状态 |
| --- | --- | --- | --- | --- |
| GET | `/api/content` | 公开 | 静态内容结构 | 已实现 |
| GET | `/api/health` | 公开 | 健康检查 | 已实现 |
| GET | `/api/admin/users` | admin | 用户列表 | 已实现 |
| GET | `/api/admin/users/{id}` | admin | 用户详情 | 规划 |
| POST | `/api/admin/users/{id}/ban` | admin | 封禁 | 规划 |
| POST | `/api/admin/users/{id}/quota` | admin | 调整额度 | 规划 |

**GET /api/content 响应结构**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `meta` | object | 标题、主角、版本、语言 |
| `intro` | object | 开场文案、新局/续读按钮文案 |
| `copy` | object | 错误提示、空提示文案 |
| `chapters` | array | 章节：`lock` / `quiz` / `jigsaw` 三类 |
| `finalLetter` | string | 终章文本，支持 `{her}`、`{me}` 占位 |
| `egg` | string | 彩蛋文本 |

**GET /api/health 响应**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | string | `ok` |
| `service` | string | 服务名 |
| `version` | string | 版本号 |
| `env` | string | 环境 |
| `uptimeSeconds` | number | 运行时长 |
| `store` | string | `sqlite` / `memory` |
| `sms` | string | `dev` / `provider` |
| `time` | string | 服务器时间 |

**GET /api/admin/users 参数**

| 参数 | 位置 | 类型 | 默认 | 约束 |
| --- | --- | --- | --- | --- |
| `limit` | query | number | 20 | 1–100 |
| `offset` | query | number | 0 | ≥ 0 |

响应 `items[]` 仅含 `id`、`nickname`、`role`、`phoneMasked`、`createdAt`、`lastLoginAt`，不含手机号密文。

### 5.7 AI 接口（规划）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/game/scripts` | Bearer 或试用设备 | 生成剧本包 |
| POST | `/api/game/ask` | Bearer | 自由提问 |
| POST | `/api/game/records` | Bearer | 上报对局记录 |
| GET | `/api/game/records` | Bearer | 对局历史 |

**POST /api/game/scripts**

| 参数 | 位置 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- | --- |
| `theme` | body | string | 是 | 枚举：民国 / 校园 / 科幻 / 古风 / 都市 |
| `style` | body | string | 是 | 枚举：本格 / 变格 / 情感 / 欢乐 |
| `difficulty` | body | string | 是 | `easy` / `normal` / `hard` |
| `playerName` | body | string | 否 | 用于称呼，≤ 20 字 |
| `mode` | body | string | 否 | `full` / `trial`，试用仅返回第一幕 |
| `Idempotency-Key` | header | string | 是 | 同一键返回同一剧本包 |

响应：`scriptId`、`schemaVersion`、`scriptPack`、`quota`（本次扣减结果）、`degraded`（是否模板降级）。

错误：`401`、`429 DAILY_LIMIT_REACHED`、`503 AI_UNAVAILABLE`、`500 SCRIPT_INVALID`。

**POST /api/game/ask**

| 参数 | 位置 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- | --- |
| `scriptId` | body | string | 是 | 当前剧本 |
| `actId` | body | string | 是 | 当前幕 |
| `question` | body | string | 是 | ≤ 200 字 |
| `clueIds` | body | string[] | 否 | 已获线索，用于上下文 |
| `turn` | body | number | 是 | 本局提问轮次 |

响应：`answer`、`blocked`（是否被安全策略拦截）、`remainingTurns`、`suggestions[]`。

错误：`400`、`401`、`403 FORBIDDEN`（剧本不属于当前用户）、`429 RATE_LIMITED`、`503 AI_UNAVAILABLE`。

**POST /api/game/records**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `scriptId` | string | 是 | 剧本 |
| `startedAt` | string | 是 | 开局时间 |
| `finishedAt` | string | 是 | 结束时间 |
| `completed` | boolean | 是 | 是否通关 |
| `chaptersDone` | number | 是 | 完成章节数 |
| `hintCount` | number | 是 | 提示次数 |

保留 180 天；到期由清理任务删除或去标识化。

### 5.8 错误码

| HTTP | code | 触发场景 | 客户端处理 |
| --- | --- | --- | --- |
| 400 | `VALIDATION_FAILED` | 参数缺失、格式或取值非法 | 展示字段错误 |
| 400 | `INVALID_JSON` | 请求体不是合法 JSON | 修复请求，不重试 |
| 400 | `CODE_INVALID` | 验证码错误、已用、不存在 | 提示重试或重发 |
| 400 | `CODE_EXPIRED` | 验证码过期 | 引导重新发送 |
| 401 | `UNAUTHORIZED` | 未登录、令牌无效、已登出、已注销 | refresh 或跳登录 |
| 401 | `SESSION_EXPIRED` | 会话过期 | refresh 或跳登录 |
| 403 | `FORBIDDEN` | 角色不足、资源不属于本人 | 提示无权限 |
| 403 | `FORBIDDEN_ORIGIN` | Origin 不在白名单 | 检查域名配置 |
| 404 | `NOT_FOUND` | 路径不存在 | 检查路径 |
| 404 | `USER_NOT_FOUND` | 用户不存在 | 跳登录 |
| 405 | `METHOD_NOT_ALLOWED` | 方法不支持，响应带 `Allow` | 修正方法 |
| 409 | `PROGRESS_CONFLICT` | `baseRevision` 不匹配 | 拉取最新后重放 |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超限 | 拆分或压缩 |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 非 JSON | 修正 Content-Type |
| 429 | `RATE_LIMITED` | 发码/登录/接口频控 | 按 `Retry-After` 等待 |
| 429 | `CODE_ATTEMPTS_EXCEEDED` | 验证码错误次数超限 | 重新发送 |
| 429 | `DAILY_LIMIT_REACHED` | 当日额度用完 | 展示 `resetAt` |
| 500 | `CONTENT_INVALID` | 内容配置加载失败 | 联系运维 |
| 500 | `INTERNAL_ERROR` | 未预期异常 | 展示通用错误 + requestId |
| 503 | `SMS_UNAVAILABLE` | 短信供应商不可用 | 稍后重试 |
| 503 | `AI_UNAVAILABLE` | 模型不可用（规划） | 降级模板或离线提示 |
| 500 | `SCRIPT_INVALID` | 生成剧本结构校验失败（规划） | 重试或降级 |

错误响应统一带 `requestId`；`message` 面向用户，技术细节只进日志。

### 5.9 限频与重试约定

| 维度 | 限制 | 响应 |
| --- | --- | --- |
| 同手机号发码冷却 | 60 s | 429 `RATE_LIMITED`，`scope=cooldown` |
| 同手机号每小时 | 5 次 | 429 `RATE_LIMITED`，`scope=phone_hour` |
| 同 IP 每小时 | 20 次 | 429 `RATE_LIMITED`，`scope=ip_hour` |
| 验证码错误 | 5 次 | 429 `CODE_ATTEMPTS_EXCEEDED` |
| 每日开局 | 5 局 | 429 `DAILY_LIMIT_REACHED` |
| 自由提问 | 20 次/局（规划） | 429 `RATE_LIMITED` |

客户端只对幂等请求重试；429 必须遵循 `Retry-After`，不得立即重试。

### 5.10 兼容与弃用

| 变更 | 现状 | 目标 | 迁移窗口 |
| --- | --- | --- | --- |
| 登录响应 | `token` | `accessToken` + `refreshToken` | 双写 2 个版本，客户端切换后移除 `token` |
| 进度鉴权 | 强制 Bearer | Bearer 或 `X-Device-Id` | 放宽，无破坏性 |
| 额度响应 | 已有 `limit/used/remaining/resetAt` | 不变 | — |
| 注销 | 立即删除 | 冷静期 | 新增字段，客户端展示倒计时 |
| 错误体 | `error.code/message/requestId` | 不变 | — |

---

## 6. 数据模型与加密

### 6.1 实体关系

```text
users 1 ─── n sessions
users 1 ─── n verification_codes（按 phone_hash 关联，非外键）
users 1 ─── n daily_quota
users 1 ─── 1 progress
users 1 ─── n game_records（规划）
device_progress 独立，按 device_id（待改进）
admin_audit_logs 独立，按 operator_id（规划）
```

### 6.2 表清单

| 表 | 用途 | 状态 |
| --- | --- | --- |
| `users` | 账号主表 | 已实现 |
| `verification_codes` | 短信验证码 | 已实现 |
| `sessions` | 会话/令牌 | 已实现（需扩展 refresh 字段） |
| `daily_quota` | 每日额度 | 已实现 |
| `progress` | 登录用户进度 | 已实现 |
| `device_progress` | 匿名设备进度 | 待改进 |
| `game_records` | 对局记录 | 规划 |
| `admin_audit_logs` | 管理审计 | 规划 |
| `refresh_tokens` | refresh 轮换链（可选，或并入 sessions） | 规划 |
| `rooms` / `room_members` | 好友房预留 | 规划 |

### 6.3 表结构

**users**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | TEXT/UUID | PK | 用户 ID |
| `phone_hash` | CHAR(64) | UNIQUE, NOT NULL | `HMAC-SHA256(AUTH_SECRET, "phone:"+号码)` |
| `phone_enc` | TEXT | NOT NULL | AES-256-GCM 密文，格式 `v1.<iv>.<tag>.<cipher>` |
| `nickname` | TEXT | NULL | 昵称，可空 |
| `role` | TEXT | NOT NULL, CHECK IN ('member','admin') | 角色 |
| `created_at` | TIMESTAMP | NOT NULL | 注册时间（UTC） |
| `last_login_at` | TIMESTAMP | NULL | 最近登录 |
| `deletion_requested_at` | TIMESTAMP | NULL | 注销申请时间（待改进） |
| `deletion_scheduled_at` | TIMESTAMP | NULL | 计划删除时间（待改进） |
| `status` | TEXT | NOT NULL DEFAULT 'active' | `active` / `pending_deletion` / `banned`（待改进） |

索引：`UNIQUE(phone_hash)`、`INDEX(created_at)`、`INDEX(status, deletion_scheduled_at)`（待改进）。

**verification_codes**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | TEXT/UUID | PK | 记录 ID |
| `phone_hash` | CHAR(64) | NOT NULL | 手机号哈希 |
| `code_hash` | CHAR(64) | NOT NULL | `HMAC-SHA256(AUTH_SECRET, "code:"+phoneHash+":"+code)` |
| `ip_hash` | CHAR(64) | NULL | 客户端 IP 的 HMAC |
| `attempts` | INTEGER | NOT NULL DEFAULT 0 | 已错误次数 |
| `max_attempts` | INTEGER | NOT NULL | 上限快照 |
| `expires_at` | TIMESTAMP | NOT NULL | 过期时间 |
| `consumed_at` | TIMESTAMP | NULL | 消费时间 |
| `created_at` | TIMESTAMP | NOT NULL | 创建时间 |

索引：`INDEX(phone_hash, created_at DESC)`、`INDEX(ip_hash, created_at DESC)`、`INDEX(expires_at)`。

**sessions**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | TEXT/UUID | PK | 会话 ID |
| `user_id` | TEXT/UUID | FK → users.id, ON DELETE CASCADE | 所属用户 |
| `token_hash` | CHAR(64) | UNIQUE, NOT NULL | access token 的 SHA-256 |
| `refresh_hash` | CHAR(64) | UNIQUE, NULL | refresh token 的 SHA-256（待改进） |
| `family_id` | TEXT | NULL | 轮换族 ID，用于重用检测（待改进） |
| `device_id` | TEXT | NULL | 设备标识（待改进） |
| `device_name` | TEXT | NULL | 设备展示名（待改进） |
| `created_at` | TIMESTAMP | NOT NULL | 创建时间 |
| `last_used_at` | TIMESTAMP | NOT NULL | 最近使用 |
| `expires_at` | TIMESTAMP | NOT NULL | access 过期 |
| `refresh_expires_at` | TIMESTAMP | NULL | refresh 过期（待改进） |
| `rotated_at` | TIMESTAMP | NULL | 最近轮换时间（待改进） |
| `revoked_at` | TIMESTAMP | NULL | 吊销时间 |

索引：`UNIQUE(token_hash)`、`UNIQUE(refresh_hash)`（待改进）、`INDEX(user_id, revoked_at)`、`INDEX(refresh_expires_at)`。

**daily_quota**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | TEXT/UUID | FK → users.id, PK(part) | 用户 |
| `quota_date` | DATE | PK(part) | `Asia/Shanghai` 自然日 |
| `used` | INTEGER | NOT NULL DEFAULT 0, CHECK ≥ 0 | 已用局数 |
| `created_at` | TIMESTAMP | NOT NULL | 创建时间 |
| `updated_at` | TIMESTAMP | NOT NULL | 更新时间 |

主键：`(user_id, quota_date)`；索引：`INDEX(quota_date)` 便于统计。

**progress**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | TEXT/UUID | PK, FK → users.id | 用户 |
| `revision` | INTEGER | NOT NULL DEFAULT 1 | 版本号 |
| `state_json` | TEXT/JSONB | NOT NULL | 进度快照 |
| `created_at` | TIMESTAMP | NOT NULL | 创建 |
| `updated_at` | TIMESTAMP | NOT NULL | 更新 |

**device_progress（待改进）**

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `device_id` | TEXT | PK | 客户端设备 UUID |
| `revision` | INTEGER | NOT NULL DEFAULT 1 | 版本号 |
| `state_json` | TEXT/JSONB | NOT NULL | 进度快照 |
| `merged_user_id` | TEXT | NULL | 已合并到的用户 |
| `created_at` | TIMESTAMP | NOT NULL | 创建 |
| `updated_at` | TIMESTAMP | NOT NULL | 更新 |

索引：`INDEX(updated_at)` 便于过期清理；`INDEX(merged_user_id)`。

**game_records（规划）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 记录 ID |
| `user_id` | UUID FK | 用户 |
| `script_id` | TEXT | 剧本 |
| `started_at` / `finished_at` | TIMESTAMP | 起止时间 |
| `completed` | BOOLEAN | 是否通关 |
| `chapters_done` | INTEGER | 完成章节 |
| `hint_count` | INTEGER | 提示次数 |
| `created_at` | TIMESTAMP | 入库时间 |

索引：`INDEX(user_id, created_at DESC)`；保留 180 天。

**admin_audit_logs（规划）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 日志 ID |
| `operator_id` | UUID | 操作者 |
| `action` | TEXT | 动作枚举 |
| `target_type` / `target_id` | TEXT | 目标 |
| `result` | TEXT | 成功/失败 |
| `request_id` | TEXT | 关联请求 |
| `created_at` | TIMESTAMP | 时间 |

### 6.4 索引设计原则

1. 所有唯一索引用哈希列或 ID，不用密文列。
2. 列表查询按 `created_at DESC` 建复合索引，避免全表扫描。
3. 清理任务按 `expires_at`、`updated_at`、`deletion_scheduled_at` 建索引。
4. 不为低基数列（如 `role`）单独建索引；管理后台查询如需要，用复合索引。
5. 索引变更走迁移，不手工改生产库。

### 6.5 加密与密钥

| 数据 | 算法 | 存储位置 | 说明 |
| --- | --- | --- | --- |
| 手机号 | AES-256-GCM | `users.phone_enc` | 格式 `v1.<iv>.<tag>.<cipher>`，IV 每次随机 |
| 手机号查询 | HMAC-SHA256 | `users.phone_hash` | 密钥 `AUTH_SECRET`，带 `phone:` 前缀 |
| 验证码 | HMAC-SHA256 | `verification_codes.code_hash` | 带 `phoneHash` 与 `code:` 前缀，防离线穷举 |
| 会话令牌 | SHA-256 | `sessions.token_hash` | 不存明文 |
| 客户端 IP | HMAC-SHA256 | `verification_codes.ip_hash` | 仅用于限频 |
| 日志 | 键级脱敏 | 日志文件 | `authorization`、`token`、`phone` 等 |

密钥要求：

| 密钥 | 长度 | 来源 | 用途 |
| --- | --- | --- | --- |
| `AUTH_SECRET` | ≥ 32 字符 | 环境变量 | HMAC pepper |
| `PHONE_ENC_KEY` | 32 字节（base64 或 64 位 hex） | 环境变量 | 手机号 AES-GCM |
| refresh token | 32 字节随机 | 运行时生成 | 不落明文 |
| AI 供应商密钥 | 供应商规定 | 密钥管理服务 | 仅服务端使用（规划） |

规则：

- 密钥不写代码、不进仓库、不进镜像；缺失时进程启动失败。
- 加密与解密只在服务层完成，controller 与 repository 不接触明文。
- 密文带版本前缀，为轮换预留；解密失败记录告警，不返回原始异常。

### 6.6 密钥轮换（目标设计）

| 密钥 | 轮换方式 | 影响 |
| --- | --- | --- |
| `PHONE_ENC_KEY` | 新增 `v2` 密钥，双读单写；后台任务逐行解密重加密为 `v2` | 无停机；未迁移行继续用 `v1` 读 |
| `AUTH_SECRET` | 不能直接更换：`phone_hash` 与 `code_hash` 都依赖它 | 需停机迁移：解密手机号 → 用新密钥重算哈希；或引入 `hash_key_version` 列 |
| refresh/access token | 更换即全体下线 | 可接受，需公告 |
| AI 供应商密钥 | 双密钥灰度 | 仅影响新请求 |

推荐做法：`users` 增加 `enc_key_version` 与 `hash_key_version`，读写按版本选择密钥；`AUTH_SECRET` 轮换前先双写哈希列。

### 6.7 迁移策略

| 环境 | 方式 | 当前版本 |
| --- | --- | --- |
| SQLite | `PRAGMA user_version` 顺序迁移，代码内执行 | v1 |
| 内存 | 无迁移，启动即建 | — |
| Postgres | 迁移工具（node-pg-migrate / Flyway / Atlas），每变更一个版本 | 规划 |
| MySQL | 提供 DDL，迁移工具同上 | 规划 |

**SQLite v1 → v2（待改进，计划内容）**

1. `sessions` 增加 `refresh_hash`、`family_id`、`device_id`、`device_name`、`refresh_expires_at`、`rotated_at`。
2. 新建 `device_progress`。
3. `users` 增加 `deletion_requested_at`、`deletion_scheduled_at`、`status`。
4. 新建 `game_records`、`admin_audit_logs`。
5. 迁移前自动备份数据库文件；迁移失败回滚并拒绝启动。

**Postgres DDL 摘要**

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  phone_hash CHAR(64) NOT NULL UNIQUE,
  phone_enc TEXT NOT NULL,
  nickname TEXT,
  role TEXT NOT NULL CHECK (role IN ('member','admin')),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL,
  last_login_at TIMESTAMPTZ,
  deletion_requested_at TIMESTAMPTZ,
  deletion_scheduled_at TIMESTAMPTZ
);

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

其余表（`verification_codes`、`sessions`、`device_progress`、`game_records`）按 6.3 字段一一对应建表；生产库时间统一 `TIMESTAMPTZ` 存 UTC。

**MySQL 说明**

- 字符集 `utf8mb4`，引擎 `InnoDB`，主键 `CHAR(36)`。
- 额度扣减用显式事务 + `SELECT ... FOR UPDATE`，或依赖唯一键与条件更新。
- `JSON` 类型存 `state_json`；时间用 `DATETIME(3)` 存 UTC。

### 6.8 数据保留与删除

| 数据 | 保留期 | 到期处理 |
| --- | --- | --- |
| 账号 | 注销后 15 天冷静期 | 物理删除 |
| 验证码 | 24 小时 | 删除 |
| 会话 | 过期后 7 天 | 删除 |
| 额度记录 | 13 个月 | 归档后删除 |
| 登录用户进度 | 账号存续期 | 注销即删 |
| 匿名设备进度 | 90 天 | 删除 |
| 对局记录 | 180 天 | 删除或去标识化 |
| 审计日志 | 180 天 | 归档 |
| 应用日志 | 30 天 | 轮转删除 |

删除必须覆盖备份与只读副本的到期清理策略；备份中的个人数据随备份周期自然淘汰，不单独修改历史备份。

---

## 7. 安全与合规

### 7.1 威胁模型与对策

| 威胁 | 场景 | 对策 | 状态 |
| --- | --- | --- | --- |
| 短信轰炸 | 脚本批量请求验证码 | 手机号冷却、小时上限、IP 上限、图形挑战（规划） | 已实现（前四项） |
| 验证码爆破 | 穷举 6 位码 | 错误次数上限、一次性消费、有效期 5 分钟 | 已实现 |
| 撞库 | 手机号+验证码组合尝试 | 登录频控、异常 IP 告警 | 部分实现 |
| 令牌窃取 | 本地存储泄露 | 短期 access、refresh 轮换、重用检测 | 待改进 |
| 越权访问 | 改 `userId` 读他人进度 | 一律从会话取 `userId`，不接受客户端传入 | 已实现 |
| 并发超额 | 多请求同时扣额度 | 单语句原子扣减、条件更新 | 已实现 |
| 多账号刷额度 | 批量注册 | 设备指纹、IP 风控、手机号实名（规划） | 规划 |
| 内容泄露 | 日志打印手机号/验证码 | 键级脱敏、开发模式限制 | 已实现 |
| AI 剧透 | 提示词注入套出真相 | 上下文字段白名单、输出剧透检测 | 规划 |
| AI 内容违规 | 生成违法或不适内容 | 输入输出双向审核、敏感词、人工抽检 | 规划 |
| 密钥泄露 | 仓库提交 `.env` | `.gitignore`、密钥只从环境变量读取、启动校验 | 已实现 |

### 7.2 频控矩阵

| 维度 | 窗口 | 上限 | 超限响应 | 状态 |
| --- | --- | --- | --- | --- |
| 同手机号发码 | 60 s | 1 次 | 429 `RATE_LIMITED` | 已实现 |
| 同手机号发码 | 1 小时 | 5 次 | 429 `RATE_LIMITED` | 已实现 |
| 同 IP 发码 | 1 小时 | 20 次 | 429 `RATE_LIMITED` | 已实现 |
| 同验证码错误 | 生命周期 | 5 次 | 429 `CODE_ATTEMPTS_EXCEEDED` | 已实现 |
| 同用户登录 | 1 分钟 | 10 次 | 429 `RATE_LIMITED` | 规划 |
| 同用户开局 | 1 天 | 5 局 | 429 `DAILY_LIMIT_REACHED` | 已实现 |
| 同用户自由提问 | 1 局 | 20 次 | 429 `RATE_LIMITED` | 规划 |
| 同 IP 全局 | 1 分钟 | 300 次 | 429 | 规划 |
| 管理接口 | 1 分钟 | 60 次 | 429 | 规划 |

### 7.3 防刷与风控

1. **发送侧**：手机号 + IP 双维度限频；同一 IP 短时间多手机号触发告警；可疑请求要求图形验证（规划）。
2. **登录侧**：连续失败锁定该手机号 10 分钟；异常地区/设备变更记录风险事件（规划）。
3. **额度侧**：新账号首日额度与老账号一致，但多账号同设备触发人工复核；管理员豁免不计入用量。
4. **AI 侧**：按用户与全局 token 预算限流；同一剧本重复生成命中缓存；异常长文本直接拒绝。
5. **管理侧**：管理接口独立限流与审计；高危操作二次确认（规划）。

### 7.4 脱敏与日志

| 数据 | 日志中处理 |
| --- | --- |
| 手机号 | 只允许掩码 `138****0000`；禁止明文 |
| 验证码 | 永不记录；dev 模式单独标记并在生产禁用 |
| 令牌 | 永不记录；只记 token 哈希前 8 位用于排障（可选） |
| 密文 | 不记录完整密文 |
| 自由提问原文 | 默认不记录；分析用途需脱敏与授权 |
| 请求体 | 不整体打印；只记录字段名与校验结果 |

日志格式：JSON Lines，字段固定 `ts`、`level`、`event`、`requestId`、`method`、`path`、`status`、`durationMs`、`userId`。生产日志保留 30 天，访问日志与错误日志分离。

### 7.5 输入校验与越权防护

- 所有请求体经统一 JSON 解析，限制 64 KB，拒绝数组与非对象。
- 手机号、验证码、进度状态、分页参数逐字段校验，错误返回字段级 `details`。
- 资源归属从会话推导：`GET/PUT /api/progress` 不接受 `userId` 参数；管理接口的目标 ID 需存在性校验。
- 剧本访问校验：`scriptId` 必须属于当前用户或当前设备，防止枚举他人剧本。
- 输出统一 JSON，禁止把内部异常堆栈、SQL、密钥返回客户端。

### 7.6 注销、删除与冷静期

| 阶段 | 行为 | 状态 |
| --- | --- | --- |
| 申请注销 | 校验 `confirm=DELETE`，记录 `deletion_requested_at`，账号进入 `pending_deletion` | 待改进 |
| 冷静期内 | 登录即撤销注销，恢复 `active`；额度与进度保留 | 待改进 |
| 到期 | 定时任务物理删除用户、进度、额度、会话、验证码；对局记录去标识化 | 待改进 |
| 立即删除（现状） | `DELETE /api/me` 直接删除全部个人数据 | 已实现 |

注意：现状是立即硬删除，不可恢复；目标设计改为 15 天冷静期。改造期间接口需保持 `204` 语义，客户端展示「已申请注销，15 天内登录可撤销」。

### 7.7 未成年人保护

| 要求 | 设计 | 状态 |
| --- | --- | --- |
| 年龄声明 | 首次登录或首次开局前勾选年龄段 | 规划 |
| 未成年人限制 | 22:00–08:00 禁止开局；单日时长上限 | 规划 |
| 内容分级 | 剧本包标注 `contentRating`，未成年人不进入恐怖/血腥题材 | 规划 |
| 消费限制 | MVP 免费，无支付；后续付费需监护人确认 | 规划 |
| 家长告知 | 隐私政策与未成年人条款单独展示 | 规划 |

### 7.8 实名与身份校验

| 项 | 设计 | 状态 |
| --- | --- | --- |
| 账号真实性 | 手机号 + 短信验证码，一号一账号 | 已实现 |
| 实名认证 | 正式上线前评估接入运营商三要素或合规实名服务 | 规划 |
| 信息边界 | 本服务不存身份证号、姓名；只存校验结果、渠道流水号与时间 | 规划 |
| 未成年人识别 | 年龄声明为主，实名结果用于冲突时校正 | 规划 |
| 人脸识别 | 非必要不引入；监管明确要求时再评估 | 规划 |

实名失败不阻塞试玩第一幕；未实名账号在正式开局或达到时长阈值时再拦截。

### 7.9 内容合规与 AI 安全

1. 剧本生成前做题材与提示词审核，命中敏感主题直接拒绝。
2. 模型输出经过敏感词与语义审核，失败则返回安全模板。
3. 剧透检测覆盖凶手名、动机、关键线索、真相段落；命中后重写，不返回原句。
4. 自由提问限制长度与轮次，拒绝要求「直接告诉我答案」的诱导。
5. 保存 AI 请求与响应的摘要（不含完整私密文本）用于申诉与抽检，保留 180 天。
6. 上线前完成小程序类目、内容安全与算法备案评估（待定项）。

### 7.10 隐私与公开仓库约束

- 公开 GitHub 仓库不提交 `.env`、`data/`、真实照片、私密文案、密钥。
- 内置示例内容仅用于开发；正式内容通过 `CONTENT_FILE` 或运营后台下发。
- 手机号、验证码、令牌不进入前端埋点与错误上报。
- 隐私政策写明收集范围、用途、保留期、注销方式与联系方式。
- 数据出境：模型与短信供应商若在境外，需评估并告知；优先选择境内节点。

---

## 8. 部署与运维

### 8.1 环境

| 环境 | 用途 | 存储 | 短信 | CORS |
| --- | --- | --- | --- | --- |
| 本地开发 | 联调 | SQLite / 内存 | `dev` | `*` |
| 测试 | 冒烟与验收 | SQLite | `dev` 或测试供应商 | 测试域名白名单 |
| 预发 | 上线前回归 | Postgres | 真实供应商（测试模板） | 预发域名 |
| 生产 | 正式 | Postgres 主从 | 真实供应商 | H5 正式域名 |

### 8.2 环境变量

| 变量 | 默认 | 必填 | 说明 |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | 是 | 生产禁 dev 短信 |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | 否 | 监听 |
| `LOG_LEVEL` | `info` | 否 | 日志级别 |
| `DATA_DIR` | `./data` | 否 | SQLite 目录 |
| `STORE_DRIVER` | `sqlite` | 否 | `sqlite` / `memory` / `postgres`（规划） |
| `STORE_FILE` | `<DATA_DIR>/progress.sqlite` | 否 | SQLite 文件 |
| `DATABASE_URL` | 空 | 生产必填 | Postgres 连接串（规划） |
| `CONTENT_FILE` | 空 | 否 | 静态内容覆盖 |
| `CORS_ORIGINS` | `*` | 生产必填 | 逗号分隔白名单，生产禁止 `*` |
| `CORS_ALLOW_CREDENTIALS` | `false` | 否 | 凭证开关 |
| `CORS_MAX_AGE_SECONDS` | `600` | 否 | 预检缓存 |
| `TRUST_PROXY` | `false` | 否 | 反向代理下读 `X-Forwarded-For` |
| `AUTH_SECRET` | 无 | 是 | HMAC pepper，≥ 32 字符 |
| `PHONE_ENC_KEY` | 无 | 是 | AES-256-GCM 密钥，32 字节 |
| `ALLOW_DEV_SMS_IN_PRODUCTION` | `false` | 否 | 生产允许 dev 短信（仅内测） |
| `SMS_DRIVER` | `dev` | 否 | `dev` / `provider` |
| `SMS_PROVIDER_ENDPOINT` | 空 | provider 必填 | 供应商地址 |
| `SMS_PROVIDER_TOKEN` | 空 | provider 必填 | 供应商密钥 |
| `SMS_SIGN_NAME` | 空 | provider 必填 | 短信签名 |
| `SMS_TEMPLATE_ID` | 空 | provider 必填 | 模板 ID |
| `CODE_TTL_SECONDS` | `300` | 否 | 验证码有效期 |
| `CODE_MAX_ATTEMPTS` | `5` | 否 | 错误次数上限 |
| `CODE_SEND_COOLDOWN_SECONDS` | `60` | 否 | 发送冷却 |
| `CODE_MAX_PER_HOUR` | `5` | 否 | 手机号小时上限 |
| `CODE_MAX_PER_IP_PER_HOUR` | `20` | 否 | IP 小时上限 |
| `SESSION_TTL_SECONDS` | `2592000` | 否 | 会话有效期 |
| `ACCESS_TOKEN_TTL_SECONDS` | `7200` | 否 | access 有效期（规划） |
| `SESSION_TOUCH_INTERVAL_SECONDS` | `3600` | 否 | 续期节流 |
| `MAX_SESSIONS_PER_USER` | `3` | 否 | 设备上限（规划） |
| `ADMIN_PHONES` | 空 | 否 | 管理员手机号白名单 |
| `DAILY_QUOTA_LIMIT` | `5` | 否 | 每日免费局数 |
| `ADMIN_UNLIMITED` | `true` | 否 | 管理员豁免 |
| `MAX_BODY_BYTES` | `65536` | 否 | 请求体上限 |
| `AI_PROVIDER_ENDPOINT` | 空 | 规划 | 模型地址 |
| `AI_PROVIDER_TOKEN` | 空 | 规划 | 模型密钥 |
| `AI_MODEL` | 空 | 规划 | 模型名 |
| `AI_TIMEOUT_MS` | `45000` | 规划 | 生成超时 |
| `AI_DAILY_BUDGET` | 空 | 规划 | 全局预算 |

### 8.3 部署拓扑

**单实例（当前可用）**

| 组件 | 规格 | 说明 |
| --- | --- | --- |
| 应用 | 1 个 Node 进程 | `node src/main.ts`，无构建 |
| 存储 | 本地 SQLite | 单写者，适合内测 |
| 反向代理 | Nginx / 云负载均衡 | TLS、限流、请求 ID |
| 日志 | 文件 + 采集 | JSON Lines |

**多实例（目标）**

| 组件 | 要求 |
| --- | --- |
| 应用 | ≥ 2 实例，无状态 |
| 存储 | Postgres 主从，连接池 |
| 会话 | 数据库校验；如需低延迟可加 Redis 缓存（规划） |
| 限额 | 依赖数据库原子写，不用进程内计数 |
| 部署 | 滚动发布，健康检查 `/api/health` |

### 8.4 CORS

| 环境 | 配置 | 规则 |
| --- | --- | --- |
| 开发 | `CORS_ORIGINS=*` | 允许任意来源，便于联调 |
| 测试 | 测试域名列表 | 精确匹配 |
| 生产 | H5 正式域名 | 禁止 `*`；`CORS_ALLOW_CREDENTIALS=true` 时更不可用 `*` |
| 小程序 | 无 Origin | CORS 不参与，但仍走 HTTPS 域名白名单 |

启动校验（待改进）：`NODE_ENV=production` 且 `CORS_ORIGINS=*` 时拒绝启动，并提示配置正式域名。

### 8.5 数据库与备份

| 项 | 本地 | 生产 |
| --- | --- | --- |
| 引擎 | SQLite | Postgres 15+ |
| 迁移 | `PRAGMA user_version` | 迁移工具版本化 |
| 备份 | 文件快照 | 每日全量 + WAL 归档 |
| 恢复目标 | 可重建 | RPO ≤ 15 分钟，RTO ≤ 2 小时 |
| 连接 | 单进程 | 连接池，最大连接数按实例数分配 |
| 监控 | 文件大小 | 慢查询、连接数、复制延迟 |

SQLite 注意事项：`node:sqlite` 仍属实验特性；单文件不适合多实例并发写；生产必须替换为 Postgres 实现。

### 8.6 短信

| 项 | 设计 |
| --- | --- |
| 适配器 | `SmsSender` 接口，`dev` 与 `provider` 两种实现 |
| dev | 不发送，日志打印验证码（手机号掩码），响应带 `devCode` |
| provider | 调用供应商 HTTP API，模板参数为验证码与有效期 |
| 失败 | 统一转 `503 SMS_UNAVAILABLE`，不泄露供应商报文 |
| 重试 | 供应商 5xx 可重试 1 次；超时不重试，避免重复短信 |
| 回执 | 记录发送结果与消息 ID，不含手机号明文 |
| 供应商 | 待定（阿里云 / 腾讯云 / 华为云），需支持模板与签名报备 |

### 8.7 密钥管理

| 项 | 要求 |
| --- | --- |
| 存储 | 密钥管理服务或部署平台 Secret，不放仓库与镜像 |
| 注入 | 运行时环境变量；容器不写入镜像层 |
| 权限 | 仅应用实例可读；运维操作留痕 |
| 轮换 | 手机号密钥双版本读写；`AUTH_SECRET` 需迁移哈希列 |
| 泄露处置 | 立即轮换、吊销全部会话、评估手机号重加密、通知受影响用户 |
| 审计 | 每次读取密钥不记值，只记版本与用途 |

### 8.8 监控与告警

| 指标 | 阈值 | 告警 |
| --- | --- | --- |
| 可用性 | `/api/health` 连续 3 次失败 | P1 |
| 5xx 比例 | 5 分钟 > 1% | P1 |
| P95 延迟 | 业务接口 > 800 ms | P2 |
| 额度拒绝率 | 异常升高 | P2 |
| 发码失败率 | > 5% | P2 |
| 验证码错误率 | 单手机号 > 80% | P3（疑似爆破） |
| AI 超时率 | > 10% | P2（规划） |
| AI 成本 | 日预算 80% | P2（规划） |
| 数据库连接 | 使用率 > 80% | P2 |
| 磁盘 | 使用率 > 85% | P2 |

日志与指标都要带 `requestId`，便于从告警定位到单次请求。

### 8.9 发布与回滚

1. 发布前跑 `npm run typecheck`、`npm run smoke`，并完成第 9.7 节门禁。
2. 数据库迁移先在生产只读副本验证，再执行；迁移必须可回滚或向前兼容。
3. 采用滚动发布，先 1 个实例观察 10 分钟，再全量。
4. 回滚只回滚应用版本；数据库迁移保持向前兼容，不执行破坏性删列。
5. 每次发布记录版本、迁移版本、配置变更与回滚点。

### 8.10 容量与成本（估算，未实测）

| 项 | 假设 | 估算 |
| --- | --- | --- |
| 日活 | 1,000 | — |
| 人均局数 | 2 局 | 2,000 局/日 |
| 剧本生成 token | 每局 6k–12k | 12M–24M token/日 |
| 自由提问 | 每局 8 次，每次 1k | 16M token/日 |
| 数据库 | 每用户进度 ≤ 32 KB | 1,000 用户约 32 MB |
| 带宽 | 剧本包 ≤ 200 KB | 2,000 局约 400 MB/日 |

以上为容量规划假设，不是实测值；正式上线前用压测与模型账单校准。

---

## 9. 测试策略

### 9.1 测试分层

| 层 | 范围 | 工具 | 状态 |
| --- | --- | --- | --- |
| 单元测试 | 领域校验、加密、自然日计算 | node:test（规划） | 规划 |
| 接口测试 | 路由、鉴权、错误码 | 冒烟脚本 | 已实现 |
| 冒烟测试 | 端到端主路径 + 关键边界 | `npm run smoke` | 已实现（21 项） |
| 并发测试 | 额度扣减、会话刷新 | 脚本并发 | 部分实现 |
| 跨日测试 | 额度重置 | 注入时钟 | 已实现 |
| 加密落库检查 | 库中无明文手机号/验证码/令牌 | 直读 SQLite | 已实现 |
| 客户端 E2E | 状态机、离线、续读 | 小程序开发者工具 + H5 | 规划 |
| 兼容性 | iOS/Android、微信版本、浏览器 | 人工矩阵 | 规划 |
| 安全测试 | 越权、注入、限频绕过 | 手工 + 工具 | 规划 |
| 压测 | 开局、额度、AI 并发 | k6 / autocannon | 规划 |

### 9.2 冒烟清单（已实现 21 项）

| # | 用例 | 期望 |
| --- | --- | --- |
| 1 | `GET /api/health` | 200，`status=ok` |
| 2 | `GET /api/content` | 200，章节结构合法 |
| 3 | CORS 预检 | 允许来源返回正确头 |
| 4 | 发码限频 | 60 s 内第二次 429 |
| 5 | 验证码错误次数 | 达到上限返回 429 |
| 6 | 首次登录注册 | `isNewUser=true`，建号成功 |
| 7 | `GET /api/me` 鉴权 | 无 token 401，有 token 200 |
| 8 | 手机号掩码 | 响应只含 `phoneMasked` |
| 9 | 进度读写 | 按 `user_id` 存取成功 |
| 10 | 管理员鉴权 | member 访问管理接口 403 |
| 11 | 管理员访问 | admin 访问管理接口 200 |
| 12 | 验证码一次性 | 第二次使用失败 |
| 13 | 连续 5 次扣额 | 全部成功，`used` 递增 |
| 14 | 第 6 次扣额 | 429 `DAILY_LIMIT_REACHED` |
| 15 | 10 并发扣减 | 只成功 5 次 |
| 16 | 管理员额度豁免 | `unlimited=true`，不写用量 |
| 17 | 跨日重置 | 注入次日时钟后额度恢复 |
| 18 | 验证码过期 | 过期后返回 `CODE_EXPIRED` |
| 19 | 每小时发送上限 | 超限 429 |
| 20 | 加密落库 | 库中无手机号/验证码/令牌明文 |
| 21 | 登出与注销 | 登出后 401；注销后数据删除 |

补充手工验证：v0.1 旧库启动自动改名 `progress` 为 `progress_legacy_anonymous`；`set-role` 提升后管理接口可访问；启动日志手机号明文命中为 0。

### 9.3 并发与原子性

- 额度：N 个并发请求打同一用户，成功次数必须等于剩余额度，绝不超过上限。
- 验证码：同一验证码并发校验只允许 1 次成功。
- 进度：并发 `PUT` 带同一 `baseRevision`，只允许 1 次成功，其余 409。
- 会话：并发 refresh 只允许 1 次成功，其余判定为重用并吊销。
- 方法：脚本发压 + 直读数据库核对 `used`，重复 20 轮。

### 9.4 跨日重置

- 通过可注入 `Clock` 固定时间，验证 `quota_date` 与 `resetAt` 计算。
- 用例：23:59 扣满 → 00:00 后 `used=0`、`remaining=5`。
- 边界：UTC 16:00 对应北京时间次日 00:00；不要用本地时区推断。
- 检查 `resetAt` 与 `date` 一致，`Retry-After` 为正数。

### 9.5 加密落库检查

| 检查项 | 方法 | 通过标准 |
| --- | --- | --- |
| 手机号明文 | 全表扫描 `users` | 0 命中 |
| 手机号格式 | 检查 `phone_enc` 前缀 | 全部 `v1.` |
| 验证码明文 | 扫描 `verification_codes` | 0 命中 |
| 令牌明文 | 扫描 `sessions` | 0 命中 |
| 日志明文 | 启动后抓日志 | 0 命中 |
| 错误响应 | 触发异常 | 不含手机号/堆栈 |

### 9.6 多端与兼容

| 用例 | 期望 |
| --- | --- |
| 同一账号两端登录 | 额度共享，进度按 revision 同步 |
| 第 4 台设备登录 | 最旧会话被吊销，返回明确提示 |
| 令牌过期后刷新 | 无感续期；refresh 失效跳登录 |
| 弱网/断网 | 阅读、搜证、推理继续可用 |
| 切后台再回 | 恢复到最近稳定状态 |
| 小程序与 H5 交叉 | 进度与额度一致 |

### 9.7 质量门禁

| 门禁 | 标准 |
| --- | --- |
| 类型检查 | `npm run typecheck` 通过 |
| 冒烟 | `npm run smoke` 全通过 |
| 加密检查 | 无明文落库 |
| 接口契约 | 与第 5 章一致，错误码齐全 |
| 安全 | 无高危越权、无限频绕过 |
| 性能 | P95 ≤ 800 ms（不含 AI 生成） |
| 发布 | 迁移可回滚，配置项齐全 |

### 9.8 已知未覆盖

- 真实短信供应商未接入，发送成功率与回执未验证。
- AI 生成质量、剧透率、内容安全未做评测集。
- 多实例部署与 Postgres 未压测。
- 客户端 E2E、真机兼容、弱网矩阵尚未建立。
- 未成年人模式与冷静期删除未实现，无法验收。

---

## 10. 风险与待定项

### 10.1 风险清单

| 风险 | 影响 | 可能性 | 应对 | 状态 |
| --- | --- | --- | --- | --- |
| 短信供应商未定 | 无法真实注册，阻塞上线 | 高 | 先接一家主供应商，保留适配器；准备备用 | 待改进 |
| AI 生成超时/成本高 | 开局失败、毛利为负 | 中 | 模板降级、缓存、token 预算、限流 | 规划 |
| AI 剧透或内容违规 | 体验崩塌、合规风险 | 中 | 字段白名单、输出检测、人工抽检 | 规划 |
| 微信小程序类目/资质 | 审核驳回，无法发布 | 中 | 提前确认类目、内容安全与备案要求 | 规划 |
| 单实例 SQLite | 无法扩容，写入瓶颈 | 高 | 上生产前完成 Postgres 驱动 | 规划 |
| 密钥轮换困难 | 泄露后无法快速处置 | 中 | 版本化密钥、双读单写、迁移任务 | 规划 |
| 多账号刷额度 | 免费额度被滥用 | 中 | 设备指纹、IP 风控、实名与人工复核 | 规划 |
| 进度合并冲突 | 用户丢进度 | 中 | 合并规则 + 幂等 + 保留匿名副本 7 天 | 待改进 |
| 注销立即删除 | 误操作不可恢复 | 中 | 15 天冷静期 | 待改进 |
| 未成年人保护缺失 | 合规风险 | 中 | 年龄声明、时段与时长限制 | 规划 |
| 私密内容进公开仓库 | 隐私泄露 | 低 | 内容外置、`.gitignore`、发布检查 | 已实现 |
| 会话被窃取 | 账号被盗 | 低 | 短 access、refresh 轮换、重用检测 | 待改进 |

### 10.2 待定项

| 事项 | 待定内容 | 决策人 | 触发条件 |
| --- | --- | --- | --- |
| 短信供应商 | 阿里云 / 腾讯云 / 华为云 | 后端 + 运维 | 上线前 4 周 |
| 大模型供应商 | 模型、区域、单价、并发 | 后端 + 产品 | AI 模块开发前 |
| 剧本生成策略 | 纯生成 / 模板 + 生成 / 人工审核 | 产品 + 后端 | M3 启动前 |
| 内容审核方式 | 供应商审核 / 自建词库 / 人工 | 合规 + 后端 | 上线前 |
| 小程序类目与备案 | 游戏类目、算法备案、隐私政策 | 产品 + 合规 | 提审前 |
| 免费额度是否调整 | 5 局/日是否长期 | 产品 | 上线后 4 周数据复盘 |
| 付费模式 | 订阅 / 单局 / 道具 | 产品 | MVP 验证后 |
| 好友房范围 | 同屏 / 异步 / 实时 | 产品 | M4 规划时 |
| 数据保留期 | 对局记录 180 天是否满足合规 | 合规 | 上线前 |
| 未成年人策略 | 时段、时长、内容分级 | 产品 + 合规 | 上线前 |

---

## 11. 里程碑

| 里程碑 | 范围 | 出口标准 | 状态 |
| --- | --- | --- | --- |
| M0 服务骨架 | 健康检查、内容、匿名进度、内存/SQLite | 接口可用，冒烟通过 | 已实现（v0.1） |
| M1 账号与额度 | 手机号登录、角色、每日 5 局、加密落库、管理列表 | 21 项冒烟通过，无明文落库 | 已实现（v0.2） |
| M2 上线加固 | 匿名进度与合并、refresh 双令牌、3 设备、CORS 收紧、冷静期、Postgres 驱动 | 并发/跨日/多端用例通过，生产库可切换 | 待改进 |
| M3 AI 与客户端 MVP | 剧本生成、自由提问、复盘、Taro 双端、离线状态机 | 真机走通「登录—开局—五幕—复盘—续读」，剧透率达标 | 规划 |
| M4 发布 | 短信真实接入、监控告警、隐私政策、小程序提审 | 审核通过，线上可用性 ≥ 99.5% | 规划 |
| M5 多人预留 | 房间表结构、接口占位、同步协议草案 | 不影响单人链路，接口可灰度 | 规划 |

**依赖关系**

```text
M0 ──► M1 ──► M2 ──► M3 ──► M4
                     └────► M5（可与 M4 并行设计，不阻塞发布）
```

**M2 交付顺序建议**

1. 匿名进度 + 合并（影响面最大，先做）。
2. refresh 双令牌 + 3 设备上限（认证改造）。
3. CORS 收紧 + 冷静期删除。
4. Postgres 驱动与迁移脚本。
5. 回归冒烟与多端联调。

---

## 附录 A 能力状态汇总

| 能力 | 状态 | 备注 |
| --- | --- | --- |
| 手机号验证码登录 | 已实现 | 无密码、注册即登录 |
| 角色与管理员校验 | 已实现 | 白名单 + 脚本 |
| 每日 5 局额度 | 已实现 | 原子扣减、管理员豁免 |
| 加密落库与脱敏 | 已实现 | AES-GCM + HMAC |
| 进度按用户存取 | 已实现 | 乐观锁 |
| 匿名进度与合并 | 待改进 | 恢复 `X-Device-Id` |
| refresh 双令牌 | 待改进 | 轮换、吊销、3 设备 |
| CORS 生产收紧 | 待改进 | 禁止 `*` |
| 注销冷静期 | 待改进 | 15 天 |
| 短信真实供应商 | 待改进 | 适配器已留位 |
| Postgres 驱动 | 规划 | DDL 已给 |
| AI 剧本生成 / 问答 | 规划 | 接口契约已定 |
| 对局记录 180 天 | 规划 | 表结构已定 |
| 未成年人保护 | 规划 | 时段与分级 |
| 实名与身份校验 | 规划 | 结果与流水号落库，不存证件信息 |
| 好友房 | 规划 | 仅预留表与接口 |

## 附录 B 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1.0 | 2026-12-17 | 首版 SSTS：基于 PRD 提炼与 `apps/server` v0.2.0 代码基线，定义目标设计、接口契约、数据模型、安全合规、部署与测试策略 |

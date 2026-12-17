# AI 剧本杀 SSTS：离线优先，只有两处联网 {#ssts-overview}

服务端只负责身份、额度、进度与两处 AI 调用；**剧本生成后，阅读、搜证、推理全部离线**。账号与每日额度已在 v0.2 落地，上线前还差匿名进度合并、双令牌、CORS 收紧、Postgres 与真实短信。

- 开局生成一次剧本包，其余流程由客户端状态机驱动，断网可继续。
- 每日 5 局按北京时间自然日计算，单条条件更新完成扣减，并发不超限。
- 手机号加密落库，验证码与令牌只存哈希，日志做键级脱敏。
- 会话、匿名进度、生产数据库与短信供应商仍是待改进项。

@answer scope="代码基线 apps/server v0.2.0；AI 生成、真实短信、Postgres 未实测；容量数字为估算"
@meta locale=zh-CN

## 哪些在线，哪些离线？ {#topology}

@architecture id=ssts-topology title="AI 剧本杀系统架构（标注状态）"
| client | Taro 双端 | frontend |
| local | 本地状态机 | frontend |
| gateway | 网关与 TLS | security |
| api | API 服务 | backend |
| auth | 认证会话·已实现 | backend |
| quota | 每日额度·已实现 | backend |
| progress | 云端进度·待改进 | backend |
| ai | AI 编排·规划 | backend |
| db | SQLite / Postgres | database |
| sms | 短信供应商·待定 | external |
| llm | 大模型·待定 | external |
| client > gateway | HTTPS |
| client > local | 离线主线 | dashed |
| gateway > api | 转发 |
| api > auth | 登录与校验 |
| api > quota | 开局扣减 |
| api > progress | 存档同步 |
| api > ai | 仅两处联网 | emphasis |
| auth > sms | 下发验证码 |
| ai > llm | 生成与问答 |
| auth > db | 用户与会话 |
| quota > db | 用量记录 |
| progress > db | 进度快照 |

离线边界只有一条：剧本包生成后写入本地，章节、搜证、推理、复盘都不再请求服务端。自由提问失败时回退到本地提示，不阻塞主线。

## 登录如何完成认证？ {#auth-flow}

@sequence id=auth-sequence title="手机号验证码登录与会话校验"
| actor client | 客户端 | frontend |
| actor api | API 服务 | backend |
| actor auth | 认证服务 | backend |
| actor db | 用户库 | database |
| actor sms | 短信供应商 | external |
| phase | 发送验证码·已实现 |
| client | api | POST /api/auth/send-code |
| api | auth | 校验手机号与频控 |
| auth | sms | 下发 6 位验证码 |
| api | client | 200 + 有效期 | return |
| phase | 校验登录·目标含双令牌 |
| client | api | POST /api/auth/verify |
| api | auth | 比对验证码哈希 |
| auth | db | 首次建号、写会话 |
| auth | api | access + refresh |
| api | client | 200 + 用户摘要 | return |
| phase | 后续请求 |
| client | api | Authorization: Bearer |
| api | auth | 校验会话与角色 |
| api | client | 200 | return |
| phase | 令牌过期·待改进 |
| client | api | POST /api/auth/refresh |
| api | auth | 轮换 refresh、检测重用 |
| api | client | 新 access + refresh | return |

现状只有一个 30 天不透明令牌，滑动续期，无法单独吊销某台设备。目标改为 access 2 小时、refresh 30 天，refresh 每次轮换；同一账号最多 3 台设备，第 4 台登录时踢掉最久未使用者。

## 额度扣减如何保证不超 5 局？ {#quota-flow}

@workflow id=quota-deduct title="开局额度扣减与豁免"
| lane check | 判定身份 |
| lane deduct | 原子扣减 |
| lane start | 确认开局 |
| request | 玩家点击开局 | external | check |
| logged | 已登录? | backend | check |
| trial | 试玩第一幕 | backend | check |
| admin | 管理员? | backend | check |
| free | 豁免不计量 | backend | check |
| tryUse | 条件自增 used<5 | backend | deduct |
| success | 扣减成功 | backend | deduct |
| denied | 429 额度用尽 | backend | deduct |
| gen | 生成剧本 | backend | start |
| idem | 同键复用结果 | backend | start |
| request > logged | |
| logged > trial | 否 |
| logged > admin | 是 |
| admin > free | 是 |
| admin > tryUse | 否 |
| tryUse > success | 有行 |
| tryUse > denied | 0 行 |
| success > gen | |
| free > gen | |
| gen > idem | 幂等键 | dashed |

扣减是一条带条件的自增：`INSERT ... ON CONFLICT ... DO UPDATE ... WHERE used < limit RETURNING`。返回 0 行就说明已满 5 局，直接返回 `429 DAILY_LIMIT_REACHED`，并带 `limit`、`used`、`remaining`、`resetAt`。

## 各项能力现在到哪一步？ {#status}

| 能力 | 现状 | 目标设计 |
| --- | --- | --- |
| 手机号登录 | 已实现，注册即登录 | 保持 |
| 每日 5 局 | 已实现，并发只成功 5 次 | 加幂等键与失败退款 |
| 加密落库 | 已实现，AES-256-GCM + HMAC | 密钥版本化轮换 |
| 会话 | 单令牌 30 天 | access + refresh，3 台设备 |
| 匿名进度 | 仅登录用户 | 恢复 `X-Device-Id` 并在登录后合并 |
| CORS | 默认 `*` | 生产白名单，禁止 `*` |
| 注销 | 立即硬删除 | 15 天冷静期 |
| 生产数据库 | SQLite | Postgres 驱动，MySQL 仅给 DDL |
| 短信 | `dev` 打印验证码 | 真实供应商，适配器已留位 |
| AI 编排 | 未开发 | 剧本生成与自由提问 |
| 对局记录 | 未开发 | 保留 180 天 |
| 未成年保护 | 未开发 | 年龄声明、时段与分级 |

## 上线前还要做什么？ {#checklist}

- [ ] 进度接口恢复 `X-Device-Id`，登录后合并匿名与账号进度。
- [ ] 会话改双令牌，refresh 轮换、可吊销，验证 3 台设备上限。
- [ ] 生产环境拒绝 `CORS_ORIGINS=*`，改为 H5 正式域名。
- [ ] 接入 Postgres 驱动，跑通迁移、并发扣减与备份恢复。
- [ ] 接真实短信供应商，验证发送成功率与回执。
- [ ] 实现 15 天注销冷静期与 180 天对局记录清理。
- [ ] 补齐 AI 接口的剧透检测、内容审核与降级策略。

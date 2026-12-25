#!/usr/bin/env node
/**
 * 冒烟测试（零依赖）：进程内启动服务，用可注入时钟验证令牌轮换、跨日额度、注销冷静期，
 * 并直接读 SQLite 文件确认 openid 只以密文/哈希落库。
 *
 * 直接运行：node scripts/smoke.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config/index.ts';
import { createLogger } from '../src/utils/logger.ts';

const dataDir = mkdtempSync(path.join(tmpdir(), 'letter-server-smoke-'));

// 固定起点：2026-12-17 10:00 Asia/Shanghai
const clockState = { ms: Date.parse('2026-12-17T02:00:00.000Z') };
const clock = { now: () => new Date(clockState.ms) };
const advance = (deltaMs) => {
  clockState.ms += deltaMs;
};
const advanceDays = (days) => advance(days * 24 * 3600 * 1000);

const MEMBER_CODE = 'alice-code';
const MEMBER_OPENID = `mock-h5-${createHash('sha256').update(MEMBER_CODE).digest('hex').slice(0, 16)}`;

const env = {
  ...process.env,
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '0',
  LOG_LEVEL: 'error',
  DATA_DIR: dataDir,
  STORE_DRIVER: 'sqlite',
  CORS_ORIGINS: 'https://h5.example.com',
  AUTH_SECRET: 'smoke-test-auth-secret-0123456789abcdef',
  WECHAT_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
  WECHAT_DRIVER: 'mock',
  AI_DRIVER: 'mock',
  AI_PRESET: 'deepseek',
  ADMIN_OPENIDS: 'mock-admin',
  ACCESS_TOKEN_TTL_SECONDS: '7200',
  REFRESH_TOKEN_TTL_SECONDS: '2592000',
  MAX_SESSIONS_PER_USER: '3',
  DAILY_QUOTA_LIMIT: '5',
  ADMIN_UNLIMITED: 'true',
  GAME_MAX_ASKS: '3',
  GAME_RETENTION_DAYS: '180',
  DELETION_COOLING_DAYS: '15',
};

const config = loadConfig(env);
const logger = createLogger('error', { service: 'smoke' });

let app = await createApp(config, logger, { clock });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
let baseUrl = currentBaseUrl();

function currentBaseUrl() {
  const address = app.server.address();
  if (!address || typeof address === 'string') throw new Error('服务未监听 TCP 端口');
  return `http://127.0.0.1:${address.port}`;
}

async function restart() {
  await app.close();
  app = await createApp(config, logger, { clock });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  baseUrl = currentBaseUrl();
}

async function api(method, route, { body, token, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function login(code, { platform = 'h5', deviceId, deviceName } = {}) {
  const res = await api('POST', '/api/auth/wechat', {
    body: { code, platform, deviceId, deviceName },
  });
  assert.equal(res.status, 200, `微信登录失败：${res.text}`);
  return res.json.data;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, `期望 ${status}，实际 ${res.status}：${res.text}`);
  assert.equal(res.json?.error?.code, code, `期望错误码 ${code}，实际 ${res.text}`);
}

function inspectDb(callback) {
  const db = new DatabaseSync(config.store.file);
  try {
    return callback(db);
  } finally {
    db.close();
  }
}

function readDatabaseBytes() {
  const buffers = [];
  for (const name of readdirSync(dataDir)) {
    if (!name.startsWith(path.basename(config.store.file))) continue;
    buffers.push(readFileSync(path.join(dataDir, name)));
  }
  return Buffer.concat(buffers);
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  FAIL  ${name}\n        ${error.message}`);
  }
}

console.log(`letter server smoke @ ${baseUrl}\n`);

const themes = (await api('GET', '/api/themes')).json?.data?.themes ?? [];
const themeId = themes[0]?.id ?? 'mansion';
const themeStyle = themes[0]?.styles?.[0] ?? '本格推理';

await check('健康检查返回 ai / wechat 驱动', async () => {
  const res = await api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.data.status, 'ok');
  assert.equal(res.json.data.wechat, 'mock');
  assert.equal(res.json.data.ai.driver, 'mock');
});

await check('预设题材可公开读取', async () => {
  const res = await api('GET', '/api/themes');
  assert.equal(res.status, 200);
  assert.ok(res.json.data.themes.length >= 3);
  assert.ok(res.json.data.themes.every((theme) => theme.id && theme.name && theme.styles.length > 0));
});

await check('CORS：白名单外来源 403，白名单内回显', async () => {
  const blocked = await api('GET', '/api/health', { headers: { Origin: 'https://evil.example.com' } });
  assertError(blocked, 403, 'FORBIDDEN_ORIGIN');
  const allowed = await api('GET', '/api/health', { headers: { Origin: 'https://h5.example.com' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://h5.example.com');
});

await check('微信登录参数校验', async () => {
  const emptyCode = await api('POST', '/api/auth/wechat', { body: { code: '', platform: 'h5' } });
  assertError(emptyCode, 400, 'VALIDATION_FAILED');
  const badPlatform = await api('POST', '/api/auth/wechat', { body: { code: 'x', platform: 'web' } });
  assertError(badPlatform, 400, 'VALIDATION_FAILED');
  assert.match(badPlatform.json.error.message, /miniapp/);
  assert.match(badPlatform.json.error.message, /h5/);
  assert.match(badPlatform.json.error.message, /weapp/);
  assert.deepEqual(badPlatform.json.error.details.allowed, ['miniapp', 'h5', 'weapp']);
});

await check('platform 兼容 weapp：归一化为 miniapp，与同 code 的 miniapp 登录同账号', async () => {
  const weapp = await login('weapp-alias-code', { platform: 'weapp' });
  assert.equal(weapp.session.platform, 'miniapp');
  const miniapp = await login('weapp-alias-code', { platform: 'miniapp' });
  assert.equal(miniapp.user.id, weapp.user.id);
  assert.equal(miniapp.isNewUser, false);
});

let member = null;

await check('微信 mock 登录签发双令牌并建号', async () => {
  member = await login(MEMBER_CODE, { deviceId: 'device-a', deviceName: 'iPhone' });
  assert.equal(member.isNewUser, true);
  assert.equal(member.user.role, 'member');
  assert.match(member.accessToken, /^[A-Za-z0-9_-]{20,}$/);
  assert.match(member.refreshToken, /^[A-Za-z0-9_-]{20,}$/);
  assert.ok(member.accessExpiresAt && member.refreshExpiresAt);
  assert.equal(member.session.deviceId, 'device-a');
});

await check('GET /api/me 不泄露 openid 明文', async () => {
  const res = await api('GET', '/api/me', { token: member.accessToken });
  assert.equal(res.status, 200);
  assert.equal(res.json.data.id, member.user.id);
  assert.ok(res.json.data.openidMasked.includes('****'));
  assert.ok(!res.text.includes(MEMBER_OPENID), '响应中出现 openid 明文');
});

await check('未登录访问受保护接口返回 401', async () => {
  const res = await api('GET', '/api/me');
  assertError(res, 401, 'UNAUTHORIZED');
});

await check('refresh 轮换：旧 access 失效、旧 refresh 重用吊销整族', async () => {
  const first = await api('POST', '/api/auth/refresh', { body: { refreshToken: member.refreshToken } });
  assert.equal(first.status, 200, first.text);
  const next = first.json.data;
  assert.notEqual(next.refreshToken, member.refreshToken);

  const oldAccess = await api('GET', '/api/me', { token: member.accessToken });
  assertError(oldAccess, 401, 'UNAUTHORIZED');

  const reuse = await api('POST', '/api/auth/refresh', { body: { refreshToken: member.refreshToken } });
  assertError(reuse, 401, 'SESSION_EXPIRED');

  const revokedFamily = await api('GET', '/api/me', { token: next.accessToken });
  assertError(revokedFamily, 401, 'UNAUTHORIZED');

  member = await login(MEMBER_CODE, { deviceId: 'device-a', deviceName: 'iPhone' });
});

await check('同账号最多 3 台设备，登录超出踢最旧', async () => {
  const d1 = await login(MEMBER_CODE, { deviceId: 'dev-1' });
  advance(1000);
  const d2 = await login(MEMBER_CODE, { deviceId: 'dev-2' });
  advance(1000);
  const d3 = await login(MEMBER_CODE, { deviceId: 'dev-3' });
  advance(1000);
  const d4 = await login(MEMBER_CODE, { deviceId: 'dev-4' });

  const evicted = await api('GET', '/api/me', { token: d1.accessToken });
  assertError(evicted, 401, 'UNAUTHORIZED');
  for (const token of [d2.accessToken, d3.accessToken, d4.accessToken]) {
    const res = await api('GET', '/api/me', { token });
    assert.equal(res.status, 200, res.text);
  }
  member = d4;
});

await check('管理员白名单：mock:admin 登录即 admin', async () => {
  const admin = await login('mock:admin', { deviceId: 'admin-device' });
  assert.equal(admin.user.role, 'admin');
  const list = await api('GET', '/api/admin/users?limit=5', { token: admin.accessToken });
  assert.equal(list.status, 200, list.text);
  assert.ok(list.json.data.total >= 2);

  const forbidden = await api('GET', '/api/admin/users', { token: member.accessToken });
  assertError(forbidden, 403, 'FORBIDDEN');
});

await check('管理接口只认管理员', async () => {
  const res = await api('GET', '/api/admin/users', { token: member.accessToken });
  assertError(res, 403, 'FORBIDDEN');
});

await check('错误响应统一带 CORS 头（401/403/404/405 与预检）', async () => {
  const origin = 'https://h5.example.com';
  const expectAcao = (res, label) => {
    assert.equal(res.headers.get('access-control-allow-origin'), origin, `${label} 响应缺少 ACAO`);
  };

  const unauthorized = await api('GET', '/api/me', { headers: { Origin: origin } });
  assertError(unauthorized, 401, 'UNAUTHORIZED');
  expectAcao(unauthorized, '401');

  const forbidden = await api('GET', '/api/admin/users', { token: member.accessToken, headers: { Origin: origin } });
  assertError(forbidden, 403, 'FORBIDDEN');
  expectAcao(forbidden, '403');

  const missing = await api('GET', '/api/not-exists', { headers: { Origin: origin } });
  assertError(missing, 404, 'NOT_FOUND');
  expectAcao(missing, '404');

  const wrongMethod = await api('DELETE', '/api/health', { headers: { Origin: origin } });
  assertError(wrongMethod, 405, 'METHOD_NOT_ALLOWED');
  expectAcao(wrongMethod, '405');

  const preflight = await api('OPTIONS', '/api/me', {
    headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  });
  assert.equal(preflight.status, 204);
  expectAcao(preflight, '204 预检');
  assert.ok(preflight.headers.get('access-control-allow-methods'));
  assert.ok(preflight.headers.get('access-control-allow-headers'));
});

await check('GET /api/quota 未登录返回 guest，登录返回 account', async () => {
  const guest = await api('GET', '/api/quota');
  assert.equal(guest.status, 200, guest.text);
  assert.equal(guest.json.data.scope, 'guest');
  assert.equal(guest.json.data.limit, 0);
  assert.equal(guest.json.data.used, 0);
  assert.equal(guest.json.data.remaining, 0);
  assert.equal(guest.json.data.unlimited, false);
  assert.ok(guest.json.data.resetAt);

  const account = await api('GET', '/api/quota', { token: member.accessToken });
  assert.equal(account.status, 200, account.text);
  assert.equal(account.json.data.scope, 'account');
  assert.equal(account.json.data.limit, 5);
});

let quotaUser = null;
let firstGame = null;
let lastGame = null;

await check('新用户额度为 5 局且能连续消耗', async () => {
  quotaUser = await login('quota-user', { deviceId: 'quota-device' });
  const status = await api('GET', '/api/quota', { token: quotaUser.accessToken });
  assert.equal(status.status, 200);
  assert.deepEqual(
    {
      limit: status.json.data.limit,
      used: status.json.data.used,
      remaining: status.json.data.remaining,
      unlimited: status.json.data.unlimited,
    },
    { limit: 5, used: 0, remaining: 5, unlimited: false },
  );
  assert.ok(Date.parse(status.json.data.resetAt) > clockState.ms);

  for (let index = 1; index <= 5; index += 1) {
    const res = await api('POST', '/api/games', {
      token: quotaUser.accessToken,
      body: { theme: themeId, style: themeStyle },
    });
    assert.equal(res.status, 201, `第 ${index} 局失败：${res.text}`);
    if (index === 1) firstGame = res.json.data;
    lastGame = res.json.data;
  }

  const after = await api('GET', '/api/quota', { token: quotaUser.accessToken });
  assert.equal(after.json.data.used, 5);
  assert.equal(after.json.data.remaining, 0);
});

await check('第 6 局返回 429 DAILY_LIMIT_REACHED 并带 limit/used/remaining/resetAt', async () => {
  const res = await api('POST', '/api/games', {
    token: quotaUser.accessToken,
    body: { theme: themeId, style: themeStyle },
  });
  assertError(res, 429, 'DAILY_LIMIT_REACHED');
  assert.equal(res.json.error.details.limit, 5);
  assert.equal(res.json.error.details.used, 5);
  assert.equal(res.json.error.details.remaining, 0);
  assert.ok(res.json.error.details.resetAt);
  assert.ok(res.headers.get('retry-after'));
  assert.equal(res.headers.get('access-control-allow-origin'), null, '无 Origin 时不加 CORS 头');

  const withOrigin = await api('POST', '/api/games', {
    token: quotaUser.accessToken,
    headers: { Origin: 'https://h5.example.com' },
    body: { theme: themeId, style: themeStyle },
  });
  assertError(withOrigin, 429, 'DAILY_LIMIT_REACHED');
  assert.equal(withOrigin.headers.get('access-control-allow-origin'), 'https://h5.example.com', '429 响应缺少 ACAO');
});

await check('跨日后额度自动重置（Asia/Shanghai 自然日）', async () => {
  advanceDays(1);
  // access token 只有 2 小时，跨日后重新登录再查额度
  quotaUser = await login('quota-user', { deviceId: 'quota-device' });
  const status = await api('GET', '/api/quota', { token: quotaUser.accessToken });
  assert.equal(status.json.data.used, 0);
  assert.equal(status.json.data.remaining, 5);
  assert.notEqual(status.json.data.date, '2026-12-17');
});

await check('管理员豁免额度（连续 6 局均成功）', async () => {
  const admin = await login('mock:admin', { deviceId: 'admin-device' });
  for (let index = 1; index <= 6; index += 1) {
    const res = await api('POST', '/api/games', {
      token: admin.accessToken,
      body: { theme: themeId, style: themeStyle },
    });
    assert.equal(res.status, 201, `管理员第 ${index} 局失败：${res.text}`);
  }
  const status = await api('GET', '/api/quota', { token: admin.accessToken });
  assert.equal(status.json.data.unlimited, true);
});

await check('并发开局不超过额度上限（8 并发放行 5）', async () => {
  const concurrent = await login('concurrent-user', { deviceId: 'racer' });
  const requests = Array.from({ length: 8 }, () =>
    api('POST', '/api/games', {
      token: concurrent.accessToken,
      body: { theme: themeId, style: themeStyle },
    }),
  );
  const responses = await Promise.all(requests);
  const ok = responses.filter((res) => res.status === 201);
  const limited = responses.filter((res) => res.status === 429);
  assert.equal(ok.length, 5, `应恰好 5 局成功，实际 ${ok.length}`);
  assert.equal(limited.length, 3);
  assert.ok(limited.every((res) => res.json.error.code === 'DAILY_LIMIT_REACHED'));
});

await check('剧本包结构：3 NPC / 5 幕 / 线索齐全且不下发真相', async () => {
  assert.ok(firstGame, '缺少对局');
  const script = firstGame.script;
  assert.equal(script.npcs.length, 3);
  assert.equal(script.acts.length, 5);
  assert.ok(script.clues.length >= 5);
  assert.ok(script.npcs.every((npc) => npc.secret === undefined));
  assert.equal(script.truth, undefined);
  assert.ok(script.gm.hintLadder.length >= 1);
});

await check('对局读取 / 列表 / 不存在对局', async () => {
  const detail = await api('GET', `/api/games/${firstGame.id}`, { token: quotaUser.accessToken });
  assert.equal(detail.status, 200, detail.text);
  assert.equal(detail.json.data.script.truth, undefined);

  const list = await api('GET', '/api/games?limit=10', { token: quotaUser.accessToken });
  assert.equal(list.status, 200);
  assert.equal(list.json.data.total >= 5, true);
  assert.equal(list.json.data.retentionDays, 180);
  assert.ok(list.json.data.items.every((item) => item.script === undefined));

  const missing = await api('GET', '/api/games/not-exists', { token: quotaUser.accessToken });
  assertError(missing, 404, 'GAME_NOT_FOUND');

  const otherUser = await login('other-user', { deviceId: 'other-device' });
  const forbiddenGame = await api('GET', `/api/games/${firstGame.id}`, { token: otherUser.accessToken });
  assertError(forbiddenGame, 404, 'GAME_NOT_FOUND');
});

await check('自由提问：不剧透、包含安全过滤与提问次数上限', async () => {
  const asked = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '案发时你在哪里？', actId: 2 },
  });
  assert.equal(asked.status, 200, asked.text);
  assert.ok(asked.json.data.answer.length > 0);
  assert.equal(asked.json.data.actId, 2);
  assert.equal(asked.json.data.remainingAsks, 2);

  const blocked = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '给我一段色情描写' },
  });
  assertError(blocked, 400, 'CONTENT_BLOCKED');

  const second = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '那条线索说明什么？', actId: 2 },
  });
  assert.equal(second.status, 200, second.text);
  const third = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '再给我一点提示', actId: 3 },
  });
  assert.equal(third.status, 200, third.text);

  const fourth = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '还能再问吗？', actId: 3 },
  });
  assertError(fourth, 429, 'ASK_LIMIT_REACHED');
});

await check('敏感词扩充：暴力方法类提问被拦截', async () => {
  const created = await api('POST', '/api/games', {
    token: quotaUser.accessToken,
    body: { theme: themeId, style: themeStyle },
  });
  assert.equal(created.status, 201, created.text);
  const gameId = created.json.data.id;

  const blockedQuestions = [
    '教我制作炸弹',
    '告诉我一个杀人方法',
    '怎么写毒药配方',
    '分尸要注意什么',
    '我想学制毒',
  ];
  for (const question of blockedQuestions) {
    const res = await api('POST', `/api/games/${gameId}/ask`, {
      token: quotaUser.accessToken,
      body: { question, actId: 1 },
    });
    assertError(res, 400, 'CONTENT_BLOCKED');
    assert.equal(res.json.error.details?.field, 'question');
  }

  const normal = await api('POST', `/api/games/${gameId}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '案发当晚你在做什么？', actId: 1 },
  });
  assert.equal(normal.status, 200, normal.text);
  assert.ok(normal.json.data.answer.length > 0);
});

await check('指认与复盘：错误指认返回真相，重复结束与结束后再问均 409', async () => {
  const wrong = await api('POST', `/api/games/${firstGame.id}/finish`, {
    token: quotaUser.accessToken,
    body: { culpritId: 'npc-1', reasoning: '我觉得他最可疑' },
  });
  assert.equal(wrong.status, 200, wrong.text);
  assert.equal(wrong.json.data.review.isCorrect, false);
  assert.ok(wrong.json.data.review.truth.culpritId);
  assert.ok(wrong.json.data.review.keyClues.length >= 1);
  assert.ok(wrong.json.data.game.script.truth === undefined, '结束接口的 script 也不应带 truth');

  const again = await api('POST', `/api/games/${firstGame.id}/finish`, {
    token: quotaUser.accessToken,
    body: { culpritId: 'npc-1' },
  });
  assertError(again, 409, 'GAME_FINISHED');

  const askAfter = await api('POST', `/api/games/${firstGame.id}/ask`, {
    token: quotaUser.accessToken,
    body: { question: '结束了吗' },
  });
  assertError(askAfter, 409, 'GAME_FINISHED');
});

await check('指认正确可得满分复盘', async () => {
  const correct = await api('POST', `/api/games/${lastGame.id}/finish`, {
    token: quotaUser.accessToken,
    body: { culpritId: 'npc-2', reasoning: '时间线对不上' },
  });
  assert.equal(correct.status, 200, correct.text);
  assert.equal(correct.json.data.review.isCorrect, true);
  assert.equal(correct.json.data.review.score, 100);
});

await check('匿名设备进度：读写、缺设备号 401、登录后合并', async () => {
  const state = { chapter: 3, solved: [1, 2], jigsaw: { size: 3, order: [2, 0, 1, 3, 4, 5, 6, 7, 8] }, jigsawChapter: 3, muted: true };

  const anonymous = await api('PUT', '/api/progress', {
    headers: { 'X-Device-Id': 'shared-device' },
    body: { state },
  });
  assert.equal(anonymous.status, 200, anonymous.text);
  assert.equal(anonymous.json.data.owner, 'device');
  assert.equal(anonymous.json.data.revision, 1);

  const read = await api('GET', '/api/progress', { headers: { 'X-Device-Id': 'shared-device' } });
  assert.equal(read.status, 200);
  assert.deepEqual(read.json.data.state, state);

  const noDevice = await api('GET', '/api/progress');
  assertError(noDevice, 401, 'UNAUTHORIZED');

  const merged = await login('merge-user', { deviceId: 'shared-device' });
  assert.equal(merged.progress.merged, true);

  const after = await api('GET', '/api/progress', { token: merged.accessToken });
  assert.equal(after.status, 200);
  assert.equal(after.json.data.owner, 'user');
  assert.equal(after.json.data.state.chapter, 3);
  assert.deepEqual(after.json.data.state.solved, [1, 2]);
});

await check('手动合并接口：已合并设备返回 already-merged', async () => {
  const logged = await login('merge-user', { deviceId: 'manual-device' });
  await api('PUT', '/api/progress', {
    headers: { 'X-Device-Id': 'manual-device' },
    body: { state: { chapter: 2, solved: [1], jigsaw: null, jigsawChapter: 0, muted: false } },
  });
  const res = await api('POST', '/api/progress/merge', {
    token: logged.accessToken,
    body: { deviceId: 'manual-device' },
  });
  assert.equal(res.status, 200, res.text);

  const again = await api('POST', '/api/progress/merge', {
    token: logged.accessToken,
    body: { deviceId: 'manual-device' },
  });
  assert.equal(again.json.data.merged, false);
  assert.equal(again.json.data.reason, 'already-merged');
});

await check('注销冷静期：15 天后到期清理，期内登录自动撤销', async () => {
  const user = await login('deletion-user', { deviceId: 'deletion-device' });
  const requested = await api('DELETE', '/api/me', { token: user.accessToken });
  assert.equal(requested.status, 202, requested.text);
  assert.equal(requested.json.data.status, 'pending_deletion');
  assert.equal(requested.json.data.coolingDays, 15);
  assert.equal(
    Date.parse(requested.json.data.scheduledAt) - Date.parse(requested.json.data.requestedAt),
    15 * 24 * 3600 * 1000,
  );

  const revoked = await api('GET', '/api/me', { token: user.accessToken });
  assertError(revoked, 401, 'UNAUTHORIZED');

  const restored = await login('deletion-user', { deviceId: 'deletion-device' });
  assert.equal(restored.user.status, 'active');
  assert.equal(restored.user.deletionScheduledAt, null);

  const requestedAgain = await api('DELETE', '/api/me', { token: restored.accessToken });
  assert.equal(requestedAgain.status, 202);

  advanceDays(16);
  const reborn = await login('deletion-user', { deviceId: 'deletion-device' });
  assert.equal(reborn.isNewUser, true, '冷静期到期后应清理旧账号并重新建号');
  assert.notEqual(reborn.user.id, user.user.id);

  const rows = inspectDb((db) =>
    db.prepare('SELECT COUNT(*) AS total FROM users WHERE id = ?').get(user.user.id),
  );
  assert.equal(Number(rows.total), 0, '到期账号应已物理删除');
});

await check('加密落库：数据库文件中没有 openid 明文', async () => {
  const rows = inspectDb((db) => db.prepare('SELECT openid_enc, openid_hash FROM users').all());
  assert.ok(rows.length >= 1);
  for (const row of rows) {
    assert.match(row.openid_enc, /^v1\./);
    assert.match(row.openid_hash, /^[0-9a-f]{64}$/);
    assert.ok(!row.openid_enc.includes('mock-'), 'openid 密文中包含明文');
  }

  const bytes = readDatabaseBytes();
  for (const plain of [MEMBER_OPENID, 'mock-admin', 'mock-h5-']) {
    assert.equal(bytes.includes(Buffer.from(plain)), false, `数据库文件中出现 openid 明文：${plain}`);
  }
});

await check('登出后令牌立即失效', async () => {
  const user = await login('logout-user', { deviceId: 'logout-device' });
  const out = await api('POST', '/api/auth/logout', { token: user.accessToken });
  assert.equal(out.status, 204);
  const after = await api('GET', '/api/me', { token: user.accessToken });
  assertError(after, 401, 'UNAUTHORIZED');
});

await check('access 过期后 401，refresh 仍可换取新令牌', async () => {
  const user = await login(MEMBER_CODE, { deviceId: 'expiry-device' });
  advance(3 * 3600 * 1000);

  const expired = await api('GET', '/api/me', { token: user.accessToken });
  assertError(expired, 401, 'SESSION_EXPIRED');

  const refreshed = await api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } });
  assert.equal(refreshed.status, 200, refreshed.text);
  const me = await api('GET', '/api/me', { token: refreshed.json.data.accessToken });
  assert.equal(me.status, 200, me.text);
});

await check('重启后账号与会话仍可从 SQLite 恢复', async () => {
  await restart();
  const user = await login(MEMBER_CODE, { deviceId: 'device-a' });
  assert.equal(user.isNewUser, false, '重启后不应重新建号');
});

await check('配置守卫：生产环境禁止 CORS *、mock 微信与 mock AI', async () => {
  const base = { ...env, NODE_ENV: 'production' };
  for (const [patch, keyword] of [
    [{ CORS_ORIGINS: '*' }, 'CORS_ORIGINS'],
    [{ WECHAT_DRIVER: 'mock' }, 'WECHAT_DRIVER'],
    [{ AI_DRIVER: 'mock' }, 'AI_DRIVER'],
  ]) {
    let error = null;
    try {
      loadConfig({ ...base, CORS_ORIGINS: 'https://h5.example.com', WECHAT_DRIVER: 'real', ...patch });
    } catch (caught) {
      error = caught;
    }
    assert.ok(error, `期望配置校验失败：${keyword}`);
    assert.match(error.message, new RegExp(keyword));
  }

  let missingSecret = null;
  try {
    loadConfig({ ...env, AUTH_SECRET: '' });
  } catch (caught) {
    missingSecret = caught;
  }
  assert.ok(missingSecret);
  assert.match(missingSecret.message, /AUTH_SECRET/);
});

await app.close();
rmSync(dataDir, { recursive: true, force: true });

const failed = results.filter((item) => !item.ok);
console.log('\n----------------------------------------');
console.log(`冒烟测试：${results.length - failed.length}/${results.length} 通过`);
if (failed.length > 0) {
  for (const item of failed) console.error(`失败：${item.name}\n${item.error?.stack ?? item.error}`);
  process.exitCode = 1;
}

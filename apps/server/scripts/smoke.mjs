#!/usr/bin/env node
/**
 * 冒烟测试（零依赖）：在进程内启动服务，用可注入时钟验证验证码过期、跨日额度重置与会话过期，
 * 并直接读 SQLite 确认手机号/验证码/令牌只以密文或哈希落库。
 *
 * 直接运行：node scripts/smoke.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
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
const advanceSeconds = (seconds) => advance(seconds * 1000);

const ADMIN_PHONE = '13800000001';
const MEMBER_PHONE = '13800000002';
const EXPIRED_PHONE = '13800000003';
const RATE_PHONE = '13800000004';
const QUOTA_PHONE = '13800000005';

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
  PHONE_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
  SMS_DRIVER: 'dev',
  ADMIN_PHONES: ADMIN_PHONE,
  CODE_MAX_ATTEMPTS: '3',
  CODE_MAX_PER_HOUR: '4',
  CODE_MAX_PER_IP_PER_HOUR: '1000',
  CODE_SEND_COOLDOWN_SECONDS: '60',
  SESSION_TTL_SECONDS: '86400',
  DAILY_QUOTA_LIMIT: '5',
  ADMIN_UNLIMITED: 'true',
};

const config = loadConfig(env);
const logger = createLogger('error', { service: 'smoke' });

let app = await createApp(config, logger, { clock });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const address = app.server.address();
if (!address || typeof address === 'string') throw new Error('服务未监听 TCP 端口');
const baseUrl = `http://127.0.0.1:${address.port}`;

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

async function sendCode(phone) {
  const res = await api('POST', '/api/auth/send-code', { body: { phone } });
  return res;
}

async function login(phone) {
  const sent = await sendCode(phone);
  assert.equal(sent.status, 200, `send-code 失败：${sent.text}`);
  const code = sent.json.data.devCode;
  assert.match(String(code), /^\d{6}$/, 'dev 模式应返回 devCode');
  const verified = await api('POST', '/api/auth/verify', { body: { phone, code } });
  assert.equal(verified.status, 200, `verify 失败：${verified.text}`);
  return { ...verified.json.data, code };
}

function inspectDb(callback) {
  const db = new DatabaseSync(config.store.file);
  try {
    return callback(db);
  } finally {
    db.close();
  }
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

const state = {};

async function main() {
  await check('GET /api/health 与 /api/content 可用', async () => {
    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.status, 'ok');
    const content = await api('GET', '/api/content');
    assert.equal(content.status, 200);
    assert.equal(content.json.data.chapters.length, 5);
  });

  await check('CORS：白名单来源预检放行、非白名单 403', async () => {
    const preflight = await fetch(`${baseUrl}/api/auth/send-code`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://h5.example.com', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://h5.example.com');

    const denied = await api('GET', '/api/content', { headers: { Origin: 'https://evil.example.com' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error.code, 'FORBIDDEN_ORIGIN');
  });

  await check('发送验证码后立即重发被限频（RATE_LIMITED）', async () => {
    const first = await sendCode(MEMBER_PHONE);
    assert.equal(first.status, 200);
    state.memberCode1 = first.json.data.devCode;

    const second = await sendCode(MEMBER_PHONE);
    assert.equal(second.status, 429);
    assert.equal(second.json.error.code, 'RATE_LIMITED');
    assert.equal(second.json.error.details.scope, 'cooldown');
  });

  await check('验证码错误累计到上限后锁定，正确验证码也拒绝', async () => {
    const wrong1 = await api('POST', '/api/auth/verify', { body: { phone: MEMBER_PHONE, code: '000000' } });
    assert.equal(wrong1.status, 400);
    assert.equal(wrong1.json.error.code, 'CODE_INVALID');
    assert.equal(wrong1.json.error.details.remainingAttempts, 2);

    const wrong2 = await api('POST', '/api/auth/verify', { body: { phone: MEMBER_PHONE, code: '000001' } });
    assert.equal(wrong2.status, 400);
    assert.equal(wrong2.json.error.details.remainingAttempts, 1);

    const wrong3 = await api('POST', '/api/auth/verify', { body: { phone: MEMBER_PHONE, code: '000002' } });
    assert.equal(wrong3.status, 429);
    assert.equal(wrong3.json.error.code, 'CODE_ATTEMPTS_EXCEEDED');

    const correct = await api('POST', '/api/auth/verify', { body: { phone: MEMBER_PHONE, code: state.memberCode1 } });
    assert.equal(correct.status, 429);
    assert.equal(correct.json.error.code, 'CODE_ATTEMPTS_EXCEEDED');
  });

  await check('正确验证码完成注册（首次建号）并下发会话 token', async () => {
    advanceSeconds(61);
    const sent = await sendCode(MEMBER_PHONE);
    assert.equal(sent.status, 200, sent.text);
    const code = sent.json.data.devCode;
    state.memberCode = code;

    const verified = await api('POST', '/api/auth/verify', { body: { phone: MEMBER_PHONE, code } });
    assert.equal(verified.status, 200, verified.text);
    const data = verified.json.data;
    assert.equal(data.isNewUser, true);
    assert.equal(data.user.role, 'member');
    assert.equal(data.user.phoneMasked, '138****0002');
    assert.ok(data.token.length > 20);
    assert.ok(Date.parse(data.expiresAt) > clockState.ms);
    state.memberToken = data.token;
    state.memberUserId = data.user.id;
    assert.ok(!verified.text.includes(MEMBER_PHONE), '响应体不应出现手机号明文');
  });

  await check('GET /api/me 需要登录且返回掩码手机号', async () => {
    const anonymous = await api('GET', '/api/me');
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.json.error.code, 'UNAUTHORIZED');

    const me = await api('GET', '/api/me', { token: state.memberToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.id, state.memberUserId);
    assert.equal(me.json.data.phoneMasked, '138****0002');
    assert.ok(!me.text.includes(MEMBER_PHONE));
  });

  await check('进度按 user_id 存取，未登录不可访问', async () => {
    const anonymous = await api('GET', '/api/progress');
    assert.equal(anonymous.status, 401);

    const saved = await api('PUT', '/api/progress', {
      token: state.memberToken,
      body: { baseRevision: 0, state: { chapter: 2, solved: [1] } },
    });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.json.data.revision, 1);

    const read = await api('GET', '/api/progress', { token: state.memberToken });
    assert.equal(read.status, 200);
    assert.equal(read.json.data.state.chapter, 2);
    assert.equal(read.json.data.userId, state.memberUserId);
  });

  await check('白名单手机号登录即为 admin，管理接口校验角色', async () => {
    const admin = await login(ADMIN_PHONE);
    assert.equal(admin.isNewUser, true);
    assert.equal(admin.user.role, 'admin');
    state.adminToken = admin.token;
    state.adminCode = admin.code;

    const list = await api('GET', '/api/admin/users', { token: admin.token });
    assert.equal(list.status, 200, list.text);
    assert.ok(list.json.data.total >= 2);
    assert.ok(list.json.data.items.every((item) => !('phone' in item) && 'phoneMasked' in item));
    assert.ok(!list.text.includes(MEMBER_PHONE));

    const forbidden = await api('GET', '/api/admin/users', { token: state.memberToken });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.json.error.code, 'FORBIDDEN');
  });

  await check('验证码一次性：重复使用返回 CODE_INVALID', async () => {
    const replay = await api('POST', '/api/auth/verify', { body: { phone: ADMIN_PHONE, code: state.adminCode } });
    assert.equal(replay.status, 400);
    assert.equal(replay.json.error.code, 'CODE_INVALID');
  });

  await check('每日额度：连续 5 次成功，第 6 次 DAILY_LIMIT_REACHED', async () => {
    const initial = await api('GET', '/api/quota', { token: state.memberToken });
    assert.equal(initial.status, 200);
    assert.equal(initial.json.data.limit, 5);
    assert.equal(initial.json.data.used, 0);
    assert.equal(initial.json.data.remaining, 5);
    assert.equal(initial.json.data.unlimited, false);
    assert.equal(initial.json.data.date, '2026-12-17');
    assert.equal(initial.json.data.resetAt, '2026-12-17T16:00:00.000Z');
    state.resetAt = initial.json.data.resetAt;

    for (let index = 1; index <= 5; index += 1) {
      const consumed = await api('POST', '/api/quota/consume', { token: state.memberToken });
      assert.equal(consumed.status, 200, consumed.text);
      assert.equal(consumed.json.data.used, index);
      assert.equal(consumed.json.data.remaining, 5 - index);
    }

    const rejected = await api('POST', '/api/quota/consume', { token: state.memberToken });
    assert.equal(rejected.status, 429);
    assert.equal(rejected.json.error.code, 'DAILY_LIMIT_REACHED');
    assert.deepEqual(rejected.json.error.details, {
      limit: 5,
      used: 5,
      remaining: 0,
      resetAt: state.resetAt,
    });
    assert.ok(rejected.headers.get('retry-after'));
  });

  await check('并发扣减 10 次只成功 5 次', async () => {
    const user = await login(QUOTA_PHONE);
    state.quotaToken = user.token;
    state.quotaUserId = user.user.id;

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => api('POST', '/api/quota/consume', { token: user.token })),
    );
    const succeeded = responses.filter((res) => res.status === 200);
    const rejected = responses.filter((res) => res.status === 429);
    assert.equal(succeeded.length, 5);
    assert.equal(rejected.length, 5);
    assert.ok(rejected.every((res) => res.json.error.code === 'DAILY_LIMIT_REACHED'));

    const quota = await api('GET', '/api/quota', { token: user.token });
    assert.equal(quota.json.data.used, 5);
    assert.equal(quota.json.data.remaining, 0);
  });

  await check('管理员不受每日额度限制（ADMIN_UNLIMITED=true）', async () => {
    for (let index = 0; index < 7; index += 1) {
      const consumed = await api('POST', '/api/quota/consume', { token: state.adminToken });
      assert.equal(consumed.status, 200, consumed.text);
      assert.equal(consumed.json.data.unlimited, true);
      assert.equal(consumed.json.data.used, 0);
    }
  });

  await check('跨日（Asia/Shanghai）后额度重置', async () => {
    const resetMs = Date.parse(state.resetAt);
    advance(resetMs - clockState.ms + 1000);

    const status = await api('GET', '/api/quota', { token: state.memberToken });
    assert.equal(status.status, 200);
    assert.equal(status.json.data.date, '2026-12-18');
    assert.equal(status.json.data.used, 0);
    assert.equal(status.json.data.remaining, 5);

    const consumed = await api('POST', '/api/quota/consume', { token: state.memberToken });
    assert.equal(consumed.status, 200);
    assert.equal(consumed.json.data.used, 1);

    const quotaUser = await api('GET', '/api/quota', { token: state.quotaToken });
    assert.equal(quotaUser.json.data.used, 0, '其他用户也应跨日重置');
  });

  await check('验证码过期返回 CODE_EXPIRED', async () => {
    const sent = await sendCode(EXPIRED_PHONE);
    assert.equal(sent.status, 200, sent.text);
    advanceSeconds(CODE_TTL_SECONDS + 1);
    const verified = await api('POST', '/api/auth/verify', {
      body: { phone: EXPIRED_PHONE, code: sent.json.data.devCode },
    });
    assert.equal(verified.status, 400);
    assert.equal(verified.json.error.code, 'CODE_EXPIRED');
  });

  await check('同一手机号每小时发送次数受限（phone_hour）', async () => {
    for (let index = 0; index < 4; index += 1) {
      if (index > 0) advanceSeconds(61);
      const sent = await sendCode(RATE_PHONE);
      assert.equal(sent.status, 200, `第 ${index + 1} 次发送应成功：${sent.text}`);
    }
    advanceSeconds(61);
    const limited = await sendCode(RATE_PHONE);
    assert.equal(limited.status, 429);
    assert.equal(limited.json.error.code, 'RATE_LIMITED');
    assert.equal(limited.json.error.details.scope, 'phone_hour');
  });

  await check('加密落库：库中不存在手机号/验证码/令牌明文', async () => {
    inspectDb((db) => {
      const users = db.prepare('SELECT id, phone_hash, phone_enc FROM users').all();
      assert.ok(users.length >= 3);
      for (const user of users) {
        assert.match(user.phone_hash, /^[0-9a-f]{64}$/);
        assert.match(user.phone_enc, /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
        assert.ok(!user.phone_enc.includes('138'), '密文中不应出现手机号片段');
        assert.ok(!user.phone_hash.includes('138'));
      }

      const plaintextHit = db
        .prepare("SELECT COUNT(*) AS total FROM users WHERE phone_enc LIKE '%1380000%' OR phone_hash LIKE '%1380000%'")
        .get();
      assert.equal(plaintextHit.total, 0);

      const sessions = db.prepare('SELECT token_hash FROM sessions').all();
      assert.ok(sessions.length > 0);
      for (const session of sessions) {
        assert.match(session.token_hash, /^[0-9a-f]{64}$/);
        assert.notEqual(session.token_hash, state.memberToken);
      }

      const codes = db.prepare('SELECT code_hash FROM verification_codes').all();
      assert.ok(codes.length > 0);
      assert.ok(codes.every((row) => /^[0-9a-f]{64}$/.test(row.code_hash)));
      assert.ok(codes.every((row) => row.code_hash !== state.memberCode && row.code_hash !== state.adminCode));

      const quota = db.prepare('SELECT user_id, quota_date, used FROM daily_quota').all();
      assert.ok(quota.every((row) => row.quota_date === '2026-12-17' || row.quota_date === '2026-12-18'));
      assert.ok(quota.every((row) => row.used <= 5));
    });
  });

  await check('注销登录后 token 立即失效', async () => {
    const logout = await api('POST', '/api/auth/logout', { token: state.memberToken });
    assert.equal(logout.status, 204);
    const me = await api('GET', '/api/me', { token: state.memberToken });
    assert.equal(me.status, 401);
  });

  await check('DELETE /api/me 删除账号及其进度/额度/会话', async () => {
    const removed = await api('DELETE', '/api/me', { token: state.quotaToken });
    assert.equal(removed.status, 204);

    const me = await api('GET', '/api/me', { token: state.quotaToken });
    assert.equal(me.status, 401);

    inspectDb((db) => {
      const user = db.prepare('SELECT COUNT(*) AS total FROM users WHERE id = ?').get(state.quotaUserId);
      assert.equal(user.total, 0);
      const quota = db.prepare('SELECT COUNT(*) AS total FROM daily_quota WHERE user_id = ?').get(state.quotaUserId);
      assert.equal(quota.total, 0);
      const progress = db.prepare('SELECT COUNT(*) AS total FROM progress WHERE user_id = ?').get(state.quotaUserId);
      assert.equal(progress.total, 0);
      const sessions = db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').get(state.quotaUserId);
      assert.equal(sessions.total, 0);
    });
  });

  await check('重启后数据仍在（SQLite 持久化）', async () => {
    await app.close();
    app = await createApp(config, logger, { clock });
    await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const restarted = app.server.address();
    if (!restarted || typeof restarted === 'string') throw new Error('重启后未监听端口');
    // 端口变化后重新指向新实例
    state.restartBaseUrl = `http://127.0.0.1:${restarted.port}`;
    const target = state.restartBaseUrl;

    const sent = await fetch(`${target}/api/auth/send-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: MEMBER_PHONE }),
    });
    const sentJson = await sent.json();
    assert.equal(sent.status, 200, JSON.stringify(sentJson));

    const verified = await fetch(`${target}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: MEMBER_PHONE, code: sentJson.data.devCode }),
    });
    assert.equal(verified.status, 200);
    const loginData = await verified.json();
    state.memberToken2 = loginData.data.token;

    const progress = await fetch(`${target}/api/progress`, {
      headers: { Authorization: `Bearer ${state.memberToken2}` },
    });
    const progressJson = await progress.json();
    assert.equal(progressJson.data.revision, 1);
    assert.equal(progressJson.data.state.chapter, 2);

    const quota = await fetch(`${target}/api/quota`, {
      headers: { Authorization: `Bearer ${state.memberToken2}` },
    });
    const quotaJson = await quota.json();
    assert.equal(quotaJson.data.used, 1, '重启后当日已用额度应保持');
  });

  await check('会话过期返回 SESSION_EXPIRED', async () => {
    advanceSeconds(SESSION_TTL_SECONDS + 1);
    const me = await fetch(`${state.restartBaseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${state.memberToken2}` },
    });
    assert.equal(me.status, 401);
    const body = await me.json();
    assert.equal(body.error.code, 'SESSION_EXPIRED');
  });

  await check('配置守卫：缺失密钥/生产环境 dev 短信直接拒绝启动', async () => {
    assert.throws(() => loadConfig({ ...env, AUTH_SECRET: '' }), /AUTH_SECRET/);
    assert.throws(() => loadConfig({ ...env, PHONE_ENC_KEY: 'short' }), /PHONE_ENC_KEY/);
    assert.throws(() => loadConfig({ ...env, NODE_ENV: 'production' }), /SMS_DRIVER=dev/);
    assert.throws(() => loadConfig({ ...env, DAILY_QUOTA_LIMIT: '0' }), /DAILY_QUOTA_LIMIT/);
  });

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  if (failed.length > 0) {
    const detail = failed.map((item) => `- ${item.name}: ${item.error?.message}`).join('\n');
    throw new Error(`冒烟测试失败：\n${detail}`);
  }
}

const CODE_TTL_SECONDS = Number(env.CODE_TTL_SECONDS ?? 300);
const SESSION_TTL_SECONDS = Number(env.SESSION_TTL_SECONDS ?? 86400);

try {
  await main();
  process.exitCode = 0;
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
} finally {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
}

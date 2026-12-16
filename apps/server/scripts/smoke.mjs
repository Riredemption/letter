#!/usr/bin/env node
/**
 * 冒烟测试：自行拉起服务（临时目录 + 随机端口），跑通 3 个接口的主路径与常见错误路径，
 * 并重启进程验证 SQLite 持久化。零依赖，直接 `node scripts/smoke.mjs`。
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = mkdtempSync(path.join(tmpdir(), 'letter-server-smoke-'));
const port = 4100 + Math.floor(Math.random() * 400);
const baseUrl = `http://127.0.0.1:${port}`;
const DEVICE_ID = 'smoke-device-0001';
const H5_ORIGIN = 'https://h5.example.com';

let child = null;
let serverOutput = '';

function startServer() {
  serverOutput = '';
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/main.ts'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDir,
      STORE_DRIVER: 'sqlite',
      CORS_ORIGINS: H5_ORIGIN,
      AUTH_MODE: 'off',
      LOG_LEVEL: 'warn',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => (serverOutput += chunk));
  child.stderr.on('data', (chunk) => (serverOutput += chunk));
}

async function stopServer() {
  if (!child) return;
  const proc = child;
  child = null;
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    proc.kill('SIGTERM');
  });
}

async function waitForHealth(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      /* 服务还没起来 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`服务在 ${timeoutMs}ms 内未就绪：\n${serverOutput}`);
}

async function api(method, route, { body, headers = {}, deviceId } = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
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

async function main() {
  startServer();
  await waitForHealth();

  await check('GET /api/health 返回 ok', async () => {
    const { status, json } = await api('GET', '/api/health');
    assert.equal(status, 200);
    assert.equal(json.data.status, 'ok');
    assert.equal(json.data.store, 'sqlite');
  });

  await check('GET /api/content 返回 5 个章节且与 letter 模型对应', async () => {
    const { status, json } = await api('GET', '/api/content');
    assert.equal(status, 200);
    const chapters = json.data.chapters;
    assert.equal(chapters.length, 5);
    assert.deepEqual(
      chapters.map((item) => item.kind),
      ['lock', 'quiz', 'jigsaw', 'lock', 'quiz'],
    );
    assert.deepEqual(
      chapters.map((item) => item.id),
      [1, 2, 3, 4, 5],
    );
    assert.equal(json.data.chapters[2].imageUrl, null, '拼图图片不应内置 Base64');
    assert.ok(json.data.finalLetter.includes('{her}'));
  });

  await check('GET /api/progress 无存档时返回 state=null、revision=0', async () => {
    const { status, json } = await api('GET', '/api/progress', { deviceId: DEVICE_ID });
    assert.equal(status, 200);
    assert.equal(json.data.revision, 0);
    assert.equal(json.data.state, null);
  });

  await check('PUT /api/progress 首次写入 baseRevision=0 成功', async () => {
    const { status, json } = await api('PUT', '/api/progress', {
      deviceId: DEVICE_ID,
      body: { baseRevision: 0, state: { chapter: 2, solved: [1], muted: false } },
    });
    assert.equal(status, 200);
    assert.equal(json.data.revision, 1);
    assert.deepEqual(json.data.state.solved, [1]);
  });

  await check('PUT 后 GET 能读回同一份进度', async () => {
    const { json } = await api('GET', '/api/progress', { deviceId: DEVICE_ID });
    assert.equal(json.data.revision, 1);
    assert.equal(json.data.state.chapter, 2);
  });

  await check('PUT 带 baseRevision=1 递增到 revision=2（deviceId 走请求体）', async () => {
    const { status, json } = await api('PUT', '/api/progress', {
      body: {
        deviceId: DEVICE_ID,
        baseRevision: 1,
        state: { chapter: 3, solved: [1, 2], jigsaw: { size: 3, order: [8, 0, 1, 2, 3, 4, 5, 6, 7] }, jigsawChapter: 3 },
      },
    });
    assert.equal(status, 200);
    assert.equal(json.data.revision, 2);
    assert.equal(json.data.state.jigsaw.size, 3);
  });

  await check('PUT 使用过期 baseRevision 返回 409 PROGRESS_CONFLICT', async () => {
    const { status, json } = await api('PUT', '/api/progress', {
      deviceId: DEVICE_ID,
      body: { baseRevision: 1, state: { chapter: 1 } },
    });
    assert.equal(status, 409);
    assert.equal(json.error.code, 'PROGRESS_CONFLICT');
    assert.equal(json.error.details.currentRevision, 2);
  });

  await check('缺少设备标识返回 400 VALIDATION_FAILED', async () => {
    const { status, json } = await api('PUT', '/api/progress', { body: { state: { chapter: 1 } } });
    assert.equal(status, 400);
    assert.equal(json.error.code, 'VALIDATION_FAILED');
  });

  await check('非法设备标识返回 400', async () => {
    const { status } = await api('GET', '/api/progress', { deviceId: 'bad id!' });
    assert.equal(status, 400);
  });

  await check('非法进度（章节不存在）返回 400 且带 issues', async () => {
    const { status, json } = await api('PUT', '/api/progress', {
      deviceId: DEVICE_ID,
      body: { state: { chapter: 99, solved: [42] } },
    });
    assert.equal(status, 400);
    assert.equal(json.error.code, 'VALIDATION_FAILED');
    assert.ok(Array.isArray(json.error.details.issues));
  });

  await check('非 JSON 请求体返回 415', async () => {
    const res = await fetch(`${baseUrl}/api/progress`, {
      method: 'PUT',
      headers: { 'X-Device-Id': DEVICE_ID, 'Content-Type': 'text/plain' },
      body: 'chapter=1',
    });
    assert.equal(res.status, 415);
    const json = await res.json();
    assert.equal(json.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  });

  await check('CORS 预检：白名单来源回显 ACAO', async () => {
    const res = await fetch(`${baseUrl}/api/progress`, {
      method: 'OPTIONS',
      headers: { Origin: H5_ORIGIN, 'Access-Control-Request-Method': 'PUT' },
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), H5_ORIGIN);
    assert.match(res.headers.get('access-control-allow-headers') ?? '', /X-Device-Id/i);
  });

  await check('CORS 白名单外来源返回 403 FORBIDDEN_ORIGIN', async () => {
    const { status, json } = await api('GET', '/api/content', { headers: { Origin: 'https://evil.example.com' } });
    assert.equal(status, 403);
    assert.equal(json.error.code, 'FORBIDDEN_ORIGIN');
  });

  await check('未知路由 404、错误方法 405', async () => {
    const notFound = await api('GET', '/api/unknown');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.json.error.code, 'NOT_FOUND');

    const methodNotAllowed = await api('POST', '/api/content', { body: {} });
    assert.equal(methodNotAllowed.status, 405);
    assert.equal(methodNotAllowed.json.error.code, 'METHOD_NOT_ALLOWED');
  });

  await check('重启进程后进度仍在（SQLite 持久化）', async () => {
    await stopServer();
    startServer();
    await waitForHealth();
    const { json } = await api('GET', '/api/progress', { deviceId: DEVICE_ID });
    assert.equal(json.data.revision, 2);
    assert.equal(json.data.state.chapter, 3);
  });

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  if (failed.length > 0) {
    const detail = results
      .filter((item) => !item.ok)
      .map((item) => `- ${item.name}: ${item.error?.message}`)
      .join('\n');
    throw new Error(`冒烟测试失败：\n${detail}\n\n服务输出：\n${serverOutput}`);
  }
}

try {
  await main();
  process.exitCode = 0;
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
} finally {
  await stopServer();
  rmSync(dataDir, { recursive: true, force: true });
}

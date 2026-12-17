import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AppConfig } from './config/index.ts';
import { API_PREFIX, SERVICE_NAME, SERVICE_VERSION } from './constants.ts';
import { createListUsersController } from './controllers/admin.controller.ts';
import { createLogoutController, createSendCodeController, createVerifyController } from './controllers/auth.controller.ts';
import { createContentController } from './controllers/content.controller.ts';
import { createHealthController } from './controllers/health.controller.ts';
import { createDeleteMeController, createGetMeController } from './controllers/me.controller.ts';
import { createGetProgressController, createPutProgressController } from './controllers/progress.controller.ts';
import { createQuotaConsumeController, createQuotaStatusController } from './controllers/quota.controller.ts';
import { AppError } from './errors/app-error.ts';
import { mapError } from './errors/error-handler.ts';
import { resolvePrincipal } from './http/auth.ts';
import { getClientIp } from './http/client-ip.ts';
import type { ApiResult, Principal, RequestContext } from './http/context.ts';
import { corsHeadersFor, preflightHeaders } from './http/cors.ts';
import { sendJson } from './http/response.ts';
import { Router } from './http/router.ts';
import { createRepositories, type Repositories } from './repositories/index.ts';
import {
  adminRoutes,
  authRoutes,
  contentRoutes,
  healthRoutes,
  meRoutes,
  progressRoutes,
  quotaRoutes,
} from './routes/index.ts';
import { createSecurityContext } from './security/crypto.ts';
import { AuthService } from './services/auth.service.ts';
import { ContentService } from './services/content.service.ts';
import { ProgressService } from './services/progress.service.ts';
import { QuotaService } from './services/quota.service.ts';
import { createSmsSender } from './services/sms/sms-sender.ts';
import { systemClock, type Clock } from './utils/clock.ts';
import { randomRequestId } from './utils/id.ts';
import type { Logger } from './utils/logger.ts';

/** 无需登录即可访问的接口（登录/发码本身、健康检查与内容下发） */
const PUBLIC_PATHS = new Set([
  `${API_PREFIX}/health`,
  `${API_PREFIX}/content`,
  `${API_PREFIX}/auth/send-code`,
  `${API_PREFIX}/auth/verify`,
]);

export interface AppOptions {
  /** 注入时钟，便于测试跨日额度与会话过期 */
  clock?: Clock;
}

export interface AppInstance {
  server: Server;
  repositories: Repositories;
  authService: AuthService;
  contentService: ContentService;
  close(): Promise<void>;
}

export async function createApp(config: AppConfig, logger: Logger, options: AppOptions = {}): Promise<AppInstance> {
  const clock = options.clock ?? systemClock;
  const repositories = await createRepositories(config);
  const security = createSecurityContext(config.security);
  const sms = createSmsSender(config, logger);

  const contentService = new ContentService(config.contentFile);
  const authService = new AuthService({
    config,
    security,
    logger,
    clock,
    sms,
    users: repositories.users,
    codes: repositories.codes,
    sessions: repositories.sessions,
    progress: repositories.progress,
    quota: repositories.quota,
  });
  const quotaService = new QuotaService({ config, quota: repositories.quota, clock });
  const progressService = new ProgressService(repositories.progress, contentService);

  const router = new Router([
    ...healthRoutes(createHealthController({ config, startedAt: Date.now() })),
    ...contentRoutes(createContentController({ contentService })),
    ...authRoutes({
      sendCode: createSendCodeController(authService),
      verify: createVerifyController(authService),
      logout: createLogoutController(authService),
    }),
    ...meRoutes({
      get: createGetMeController(authService),
      remove: createDeleteMeController(authService),
    }),
    ...adminRoutes({ users: createListUsersController(authService) }),
    ...quotaRoutes({
      status: createQuotaStatusController(quotaService),
      consume: createQuotaConsumeController(quotaService),
    }),
    ...progressRoutes({
      get: createGetProgressController(progressService),
      put: createPutProgressController(progressService),
    }),
  ]);

  const server = createServer((req, res) => {
    void handleRequest(req, res, config, logger, router, authService);
  });

  return {
    server,
    repositories,
    authService,
    contentService,
    async close() {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
      });
      await repositories.close();
    },
  };
}

/**
 * 请求主流程：请求号/日志 -> CORS -> 路由匹配 -> 会话鉴权 -> 控制器 -> 统一错误出口。
 */
async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: AppConfig,
  rootLogger: Logger,
  router: Router,
  authService: AuthService,
): Promise<void> {
  const requestId = randomRequestId();
  const logger = rootLogger.child({ requestId });
  const startedAt = process.hrtime.bigint();
  let status = 500;
  let loggedPath = req.url ?? '/';

  const finish = (result: ApiResult): void => {
    status = result.status;
    sendJson(res, result.status, result.body, {
      'X-Request-Id': requestId,
      'Cache-Control': 'no-store',
      ...result.headers,
    });
  };

  let principal: Principal | null = null;

  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    loggedPath = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();
    const corsHeaders = corsHeadersFor(req, config.cors);

    if (method === 'OPTIONS') {
      finish({ status: 204, body: undefined, headers: { ...corsHeaders, ...preflightHeaders(config.cors) } });
      return;
    }

    if (!url.pathname.startsWith(API_PREFIX)) {
      throw AppError.notFound(`接口不存在：${method} ${url.pathname}`);
    }

    // 先匹配路由，避免未登录时把 404 报成 401
    const handler = router.resolve(method, url.pathname);
    if (!PUBLIC_PATHS.has(url.pathname)) {
      principal = await resolvePrincipal(req, authService);
    }

    const ctx: RequestContext = {
      req,
      res,
      method,
      path: url.pathname,
      query: url.searchParams,
      requestId,
      config,
      logger,
      principal,
      clientIp: getClientIp(req, config.http.trustProxy),
    };

    const result = await handler(ctx);
    finish({ ...result, headers: { ...corsHeaders, ...(result.headers ?? {}) } });
  } catch (error) {
    const mapped = mapError(error, requestId, logger);
    finish({ status: mapped.status, body: mapped.body, headers: mapped.headers });
  } finally {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.info('http_request', {
      method: req.method ?? 'GET',
      path: loggedPath,
      status,
      durationMs: Math.round(durationMs * 100) / 100,
      userId: principal?.userId ?? null,
    });
  }
}

export { SERVICE_NAME, SERVICE_VERSION };

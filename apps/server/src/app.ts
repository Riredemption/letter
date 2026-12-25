import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AppConfig } from './config/index.ts';
import { API_PREFIX, SERVICE_NAME, SERVICE_VERSION } from './constants.ts';
import { createListUsersController } from './controllers/admin.controller.ts';
import { createLogoutController, createRefreshController, createWechatLoginController } from './controllers/auth.controller.ts';
import { createContentController } from './controllers/content.controller.ts';
import {
  createAskGameController,
  createCreateGameController,
  createFinishGameController,
  createGetGameController,
  createListGamesController,
  createThemesController,
} from './controllers/game.controller.ts';
import { createHealthController } from './controllers/health.controller.ts';
import { createDeleteMeController, createGetMeController } from './controllers/me.controller.ts';
import {
  createGetProgressController,
  createMergeProgressController,
  createPutProgressController,
} from './controllers/progress.controller.ts';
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
  gameRoutes,
  healthRoutes,
  meRoutes,
  progressRoutes,
  quotaRoutes,
  themeRoutes,
} from './routes/index.ts';
import { createSecurityContext } from './security/crypto.ts';
import { createAiProvider } from './services/ai/index.ts';
import { AuthService } from './services/auth.service.ts';
import { ContentService } from './services/content.service.ts';
import { GameService } from './services/game.service.ts';
import { ProgressService } from './services/progress.service.ts';
import { QuotaService } from './services/quota.service.ts';
import { createWechatProvider } from './services/wechat/wechat-provider.ts';
import { systemClock, type Clock } from './utils/clock.ts';
import { randomRequestId } from './utils/id.ts';
import type { Logger } from './utils/logger.ts';

/** 无需登录即可访问的接口（健康检查、内容、题材目录、微信登录与刷新令牌） */
const PUBLIC_PATHS = new Set([
  `${API_PREFIX}/health`,
  `${API_PREFIX}/content`,
  `${API_PREFIX}/themes`,
  `${API_PREFIX}/auth/wechat`,
  `${API_PREFIX}/auth/refresh`,
]);

/**
 * 匿名可访问、但带 Bearer 时按登录身份返回的接口：
 * GET /api/quota 未登录返回 scope=guest，登录返回 scope=account。
 */
const OPTIONAL_AUTH_PATHS = new Set([`${API_PREFIX}/quota`]);

export interface AppOptions {
  /** 注入时钟，便于测试跨日额度、access 过期与注销冷静期 */
  clock?: Clock;
  /** 启动时是否清理过期对局与到期注销账号（测试可关闭） */
  runStartupJobs?: boolean;
}

export interface AppInstance {
  server: Server;
  repositories: Repositories;
  authService: AuthService;
  gameService: GameService;
  contentService: ContentService;
  close(): Promise<void>;
}

export async function createApp(config: AppConfig, logger: Logger, options: AppOptions = {}): Promise<AppInstance> {
  const clock = options.clock ?? systemClock;
  const repositories = await createRepositories(config);
  const security = createSecurityContext(config.security);
  const wechat = createWechatProvider(config, logger);
  const ai = createAiProvider(config, logger);

  const contentService = new ContentService(config.contentFile);
  const progressService = new ProgressService(repositories.progress, contentService);
  const quotaService = new QuotaService({ config, quota: repositories.quota, clock });
  const authService = new AuthService({
    config,
    security,
    logger,
    clock,
    wechat,
    users: repositories.users,
    sessions: repositories.sessions,
    quota: repositories.quota,
    games: repositories.games,
    progress: progressService,
  });
  const gameService = new GameService({
    config,
    ai,
    games: repositories.games,
    quota: quotaService,
    clock,
    logger,
  });

  if (options.runStartupJobs !== false) {
    const purged = await authService.purgeDueDeletions();
    const cleaned = await gameService.cleanupExpired();
    if (purged > 0 || cleaned > 0) logger.info('startup_jobs_done', { purgedAccounts: purged, cleanedGames: cleaned });
  }

  const router = new Router([
    ...healthRoutes(createHealthController({ config, startedAt: Date.now() })),
    ...contentRoutes(createContentController({ contentService })),
    ...themeRoutes(createThemesController(gameService)),
    ...authRoutes({
      wechat: createWechatLoginController(authService),
      refresh: createRefreshController(authService),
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
    ...gameRoutes({
      create: createCreateGameController(gameService),
      list: createListGamesController(gameService),
      get: createGetGameController(gameService),
      ask: createAskGameController(gameService),
      finish: createFinishGameController(gameService),
    }),
    ...progressRoutes({
      get: createGetProgressController(progressService),
      put: createPutProgressController(progressService),
      merge: createMergeProgressController(progressService),
    }),
  ]);

  const server = createServer((req, res) => {
    void handleRequest(req, res, config, logger, router, authService);
  });

  return {
    server,
    repositories,
    authService,
    gameService,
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
 * 请求主流程：请求号/日志 -> CORS -> 路由匹配 -> 可选会话解析 -> 控制器 -> 统一错误出口。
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

  // CORS 头对所有响应生效（含 4xx/5xx、404/405、预检），否则浏览器会把失败当网络错误。
  // 白名单外来源在计算时抛错：此时不回显来源，只记录错误，进入主流程后按 403 返回。
  let corsHeaders: Record<string, string> = {};
  let corsError: unknown = null;
  try {
    corsHeaders = corsHeadersFor(req, config.cors);
  } catch (error) {
    corsError = error;
  }

  const finish = (result: ApiResult): void => {
    status = result.status;
    sendJson(res, result.status, result.body, {
      'X-Request-Id': requestId,
      'Cache-Control': 'no-store',
      ...corsHeaders,
      ...result.headers,
    });
  };

  let principal: Principal | null = null;

  try {
    if (corsError) throw corsError;

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    loggedPath = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      finish({ status: 204, body: undefined, headers: preflightHeaders(config.cors) });
      return;
    }

    if (!url.pathname.startsWith(API_PREFIX)) {
      throw AppError.notFound(`接口不存在：${method} ${url.pathname}`);
    }

    // 先匹配路由，避免未登录时把 404 报成 401
    const matched = router.resolve(method, url.pathname);
    if (OPTIONAL_AUTH_PATHS.has(url.pathname) && method === 'GET') {
      // 可选鉴权：带 Bearer 时校验失败照常报 401；未带则按匿名身份处理
      principal = req.headers.authorization ? await resolvePrincipal(req, authService) : null;
    } else if (!PUBLIC_PATHS.has(url.pathname)) {
      principal = await resolvePrincipal(req, authService);
    }

    const ctx: RequestContext = {
      req,
      res,
      method,
      path: url.pathname,
      params: matched.params,
      query: url.searchParams,
      requestId,
      config,
      logger,
      principal,
      clientIp: getClientIp(req, config.http.trustProxy),
    };

    finish(await matched.handler(ctx));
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

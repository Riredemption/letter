import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AppConfig } from './config/index.ts';
import { API_PREFIX } from './constants.ts';
import { createContentController } from './controllers/content.controller.ts';
import { createHealthController } from './controllers/health.controller.ts';
import { createGetProgressController, createPutProgressController } from './controllers/progress.controller.ts';
import { AppError } from './errors/app-error.ts';
import { mapError } from './errors/error-handler.ts';
import { authenticate } from './http/auth.ts';
import type { ApiResult, Principal, RequestContext } from './http/context.ts';
import { corsHeadersFor, preflightHeaders } from './http/cors.ts';
import { sendJson } from './http/response.ts';
import { Router } from './http/router.ts';
import { createProgressRepository, type ProgressRepository } from './repositories/progress.repository.ts';
import { contentRoutes, healthRoutes, progressRoutes } from './routes/index.ts';
import { ContentService } from './services/content.service.ts';
import { ProgressService } from './services/progress.service.ts';
import { randomRequestId } from './utils/id.ts';
import type { Logger } from './utils/logger.ts';

const HEALTH_PATH = '/api/health';

export interface AppInstance {
  server: Server;
  repository: ProgressRepository;
  contentService: ContentService;
  close(): Promise<void>;
}

export async function createApp(config: AppConfig, logger: Logger): Promise<AppInstance> {
  const repository = await createProgressRepository(config);
  const contentService = new ContentService(config.contentFile);
  const progressService = new ProgressService(repository, contentService);

  const router = new Router([
    ...healthRoutes(createHealthController({ config, driver: repository.driver, startedAt: Date.now() })),
    ...contentRoutes(createContentController({ contentService })),
    ...progressRoutes({
      get: createGetProgressController(progressService),
      put: createPutProgressController(progressService),
    }),
  ]);

  const server = createServer((req, res) => {
    void handleRequest(req, res, config, logger, router);
  });

  return {
    server,
    repository,
    contentService,
    async close() {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
      });
      await repository.close();
    },
  };
}

/**
 * 请求主流程：请求号/日志 -> CORS -> 鉴权 -> 路由 -> 控制器 -> 统一错误出口。
 */
async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: AppConfig,
  rootLogger: Logger,
  router: Router,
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

    const principal: Principal =
      url.pathname === HEALTH_PATH ? { type: 'anonymous', subject: 'anonymous' } : authenticate(req, config.auth);
    const handler = router.resolve(method, url.pathname);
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
    });
  }
}

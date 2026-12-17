import type { ApiResult, RouteHandler } from '../http/context.ts';
import type { AppConfig } from '../config/index.ts';
import { SERVICE_NAME, SERVICE_VERSION } from '../constants.ts';

export interface HealthControllerDeps {
  config: AppConfig;
  startedAt: number;
}

export function createHealthController(deps: HealthControllerDeps): RouteHandler {
  return (): ApiResult => ({
    status: 200,
    body: {
      data: {
        status: 'ok',
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
        env: deps.config.nodeEnv,
        uptimeSeconds: Math.floor((Date.now() - deps.startedAt) / 1000),
        store: deps.config.store.driver,
        sms: deps.config.sms.driver,
        time: new Date().toISOString(),
      },
    },
  });
}

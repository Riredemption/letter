import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './config/index.ts';
import { SERVICE_NAME } from './constants.ts';
import { createLogger } from './utils/logger.ts';

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const logger = createLogger(config.log.level, { service: SERVICE_NAME, env: config.nodeEnv });
  const app = await createApp(config, logger);

  app.server.listen(config.port, config.host, () => {
    logger.info('server_started', {
      host: config.host,
      port: config.port,
      store: config.store.driver,
      storeFile: config.store.driver === 'sqlite' ? config.store.file : null,
      contentFile: config.contentFile,
      wechatDriver: config.wechat.driver,
      aiDriver: config.ai.driver,
      aiPreset: config.ai.preset,
      aiModel: config.ai.model,
      adminOpenIdCount: config.auth.adminOpenIds.length,
      dailyQuotaLimit: config.quota.dailyLimit,
      adminUnlimited: config.quota.adminUnlimited,
      accessTtlSeconds: config.session.accessTtlSeconds,
      refreshTtlSeconds: config.session.refreshTtlSeconds,
      maxDevices: config.session.maxDevices,
      corsOrigins: config.cors.origins,
    });
  });

  app.server.on('error', (error) => {
    logger.error('server_error', { error });
    process.exitCode = 1;
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server_stopping', { signal });
    const timer = setTimeout(() => {
      logger.warn('server_force_exit', { reason: '关闭超时' });
      process.exit(1);
    }, 10_000);
    timer.unref();
    await app.close();
    logger.info('server_stopped');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error('unhandled_rejection', { error: reason });
  });
  process.on('uncaughtException', (error) => {
    logger.error('uncaught_exception', { error });
  });
}

void main();

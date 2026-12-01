import { httpServerHandler } from 'cloudflare:node';

const port = 8787;
const serverHandler = httpServerHandler(port);
let appStartup: Promise<void> | undefined;

function startApp(workerEnv: Env): Promise<void> {
  if (
    !workerEnv.HYPERDRIVE.connectionString ||
    !workerEnv.JWT_ACCESS_SECRET ||
    !workerEnv.JWT_REFRESH_SECRET ||
    !workerEnv.CORS_ORIGINS?.trim()
  ) {
    throw new Error(
      'Worker membutuhkan binding Hyperdrive, JWT secrets, dan CORS_ORIGINS.',
    );
  }

  if (!appStartup) {
    appStartup = (async () => {
      Object.assign(process.env, {
        CLOUDFLARE_WORKER: 'true',
        NODE_ENV: 'production',
        HYPERDRIVE_CONNECTION_STRING: workerEnv.HYPERDRIVE.connectionString,
        JWT_ACCESS_SECRET: workerEnv.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: workerEnv.JWT_REFRESH_SECRET,
        CORS_ORIGINS: workerEnv.CORS_ORIGINS,
      });

      const { NestFactory } = await import('@nestjs/core');
      const { AppModule } = await import('./app.module.js');
      const { configureApp } = await import('./configure-app.js');
      const app = await NestFactory.create(AppModule);
      configureApp(app);
      await app.listen(port);
    })();
  }

  return appStartup;
}

export default {
  async fetch(
    request: Request<unknown, IncomingRequestCfProperties<unknown>>,
    workerEnv: Env,
    ctx: ExecutionContext,
  ) {
    await startApp(workerEnv);
    if (!serverHandler.fetch) {
      throw new Error('Cloudflare Node HTTP handler tidak menyediakan fetch.');
    }
    return serverHandler.fetch(request, workerEnv, ctx);
  },
};

import { NestFactory } from '@nestjs/core';
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { configureApp } from './configure-app.js';

const workerEnv = env as typeof env & {
  HYPERDRIVE: { connectionString: string };
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  CORS_ORIGINS: string;
};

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

Object.assign(process.env, {
  CLOUDFLARE_WORKER: 'true',
  NODE_ENV: 'production',
  HYPERDRIVE_CONNECTION_STRING: workerEnv.HYPERDRIVE.connectionString,
  JWT_ACCESS_SECRET: workerEnv.JWT_ACCESS_SECRET,
  JWT_REFRESH_SECRET: workerEnv.JWT_REFRESH_SECRET,
  CORS_ORIGINS: workerEnv.CORS_ORIGINS,
});

const { AppModule } = await import('./app.module.js');
const app = await NestFactory.create(AppModule);
configureApp(app);
await app.listen(8787);

export default httpServerHandler({ port: 8787 });

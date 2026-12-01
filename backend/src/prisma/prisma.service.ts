import { Injectable, OnModuleDestroy, OnModuleInit, Scope } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const cloudflareWorker = process.env.CLOUDFLARE_WORKER === 'true';

@Injectable({ scope: cloudflareWorker ? Scope.REQUEST : Scope.DEFAULT })
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = process.env.HYPERDRIVE_CONNECTION_STRING;
    if (cloudflareWorker && !connectionString) {
      throw new Error('Hyperdrive belum dikonfigurasi untuk Worker.');
    }

    super(
      connectionString
        ? {
            adapter: new PrismaPg(
              new Pool({ connectionString, max: 1 }),
            ),
          }
        : undefined,
    );
  }

  async onModuleInit(): Promise<void> {
    if (!cloudflareWorker) await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    if (!cloudflareWorker) await this.$disconnect();
  }

  async closeWorkerConnection(): Promise<void> {
    await this.$disconnect();
  }
}

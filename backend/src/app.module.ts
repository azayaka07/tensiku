import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { BloodPressureModule } from './blood-pressure/blood-pressure.module.js';
import { HomeModule } from './home/home.module.js';
import { MedicationsModule } from './medications/medications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaRequestCleanupInterceptor } from './prisma/prisma-request-cleanup.interceptor.js';
import { TreatmentVisitsModule } from './treatment-visits/treatment-visits.module.js';

const cloudflareWorker = process.env.CLOUDFLARE_WORKER === 'true';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (environment: Record<string, string | undefined>) => {
        const accessSecret = environment.JWT_ACCESS_SECRET;
        const refreshSecret = environment.JWT_REFRESH_SECRET;
        if (!accessSecret || accessSecret.length < 32) {
          throw new Error(
            'JWT_ACCESS_SECRET harus diatur dengan minimal 32 karakter.',
          );
        }
        if (!refreshSecret || refreshSecret.length < 32) {
          throw new Error(
            'JWT_REFRESH_SECRET harus diatur dengan minimal 32 karakter.',
          );
        }
        if (accessSecret === refreshSecret) {
          throw new Error(
            'JWT_ACCESS_SECRET dan JWT_REFRESH_SECRET harus berbeda.',
          );
        }
        return environment;
      },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    AuthModule,
    BloodPressureModule,
    MedicationsModule,
    TreatmentVisitsModule,
    HomeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    ...(cloudflareWorker
      ? [
          {
            provide: APP_INTERCEPTOR,
            useClass: PrismaRequestCleanupInterceptor,
          },
        ]
      : []),
  ],
})
export class AppModule {}

import { Injectable, Scope } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { finalize } from 'rxjs';
import { PrismaService } from './prisma.service.js';

@Injectable({
  scope:
    process.env.CLOUDFLARE_WORKER === 'true' ? Scope.REQUEST : Scope.DEFAULT,
})
export class PrismaRequestCleanupInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ) {
    return next.handle().pipe(
      finalize(() => {
        void this.prisma.closeWorkerConnection().catch((error: unknown) => {
          console.error('Gagal menutup koneksi database Worker.', error);
        });
      }),
    );
  }
}

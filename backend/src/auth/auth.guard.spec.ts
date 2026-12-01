import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from './auth.guard.js';

describe('JwtAuthGuard', () => {
  it('rejects requests without a bearer token', async () => {
    const jwt = { verifyAsync: vi.fn() };
    const config = { getOrThrow: vi.fn() };
    const guard = new JwtAuthGuard(
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
    );
    const request = { headers: {} };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toThrow(
      'Silakan masuk terlebih dahulu.',
    );
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });
});

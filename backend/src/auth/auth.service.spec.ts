import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('AuthService', () => {
  const prisma = {
    user: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  const jwt = { signAsync: vi.fn() };
  const config = {
    getOrThrow: vi.fn((name: string) => `${name}-test-secret`),
  };
  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
    );
    jwt.signAsync.mockResolvedValue('signed-token');
  });

  it('requires explicit consent before creating an account', async () => {
    await expect(
      service.register({
        email: 'person@example.com',
        password: 'secure-password',
        name: 'Nama',
        whatsapp: '081234567890',
        consent: false,
      }),
    ).rejects.toThrow('persetujuan');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('registers with a password hash and issues both tokens', async () => {
    const user = {
      id: 'user-id',
      email: 'person@example.com',
      whatsapp: '+6281234567890',
      name: 'Nama',
      birthYear: null,
      gender: null,
      consentedAt: new Date(),
      createdAt: new Date(),
    };
    prisma.user.create.mockResolvedValue(user);
    const result = await service.register({
      email: ' Person@Example.com ',
      whatsapp: '081234567890',
      password: 'secure-password',
      name: ' Nama ',
      consent: true,
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'person@example.com',
          whatsapp: '+6281234567890',
          name: 'Nama',
          passwordHash: expect.stringMatching(/^\$2[aby]\$/),
        }),
      }),
    );
    expect(result.user).toEqual(user);
    expect(result.accessToken).toBe('signed-token');
    expect(result.refreshToken).toBe('signed-token');
  });

  it('authenticates a matching password and never returns its hash', async () => {
    const passwordHash = await bcrypt.hash('secure-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.com',
      name: 'Nama',
      passwordHash,
    });

    const result = await service.login({
      email: 'PERSON@example.com',
      password: 'secure-password',
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user.email).toBe('person@example.com');
    expect(jwt.signAsync).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])(
    'includes the remember-session choice in the refresh token (%s)',
    async (remember) => {
      const passwordHash = await bcrypt.hash('secure-password', 4);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-id',
        email: 'person@example.com',
        name: 'Nama',
        passwordHash,
      });

      await service.login({
        email: 'person@example.com',
        password: 'secure-password',
        remember,
      });

      expect(jwt.signAsync).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          typ: 'refresh',
          rememberSession: remember,
        }),
        expect.objectContaining({ expiresIn: '30d' }),
      );
    },
  );

  it('rejects invalid credentials with a user-facing Indonesian message', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({
        email: 'person@example.com',
        password: 'secure-password',
      }),
    ).rejects.toThrow('Email atau kata sandi tidak sesuai.');
  });
});

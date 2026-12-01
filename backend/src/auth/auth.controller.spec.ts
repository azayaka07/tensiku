import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

describe('AuthController web sessions', () => {
  const auth = {
    login: vi.fn(),
    refresh: vi.fn(),
    register: vi.fn(),
  };
  const response = {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  };
  const request = {
    get: vi.fn(),
    cookies: {},
  };
  const previousCorsOrigins = process.env.CORS_ORIGINS;
  let controller: AuthController;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CORS_ORIGINS = 'http://localhost:5173';
    request.get.mockReturnValue('http://localhost:5173');
    controller = new AuthController(auth as unknown as AuthService);
  });

  afterEach(() => {
    if (previousCorsOrigins === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = previousCorsOrigins;
  });

  it('stores the refresh token in an HttpOnly cookie without returning it to web code', async () => {
    const user = { id: 'user-id', email: 'person@example.com' };
    auth.login.mockResolvedValue({
      user,
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      rememberSession: true,
    });

    const result = await controller.loginForWeb(
      { email: 'person@example.com', password: 'secure-password', remember: true },
      request as unknown as Request,
      response as unknown as Response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'tensiku_refresh',
      'refresh-token',
      expect.objectContaining({
        httpOnly: true,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      }),
    );
    expect(result).toEqual({
      user,
      accessToken: 'access-token',
      tokenType: 'Bearer',
      expiresIn: 900,
    });
  });

  it('rejects web session requests from an origin that is not configured', async () => {
    request.get.mockReturnValue('https://untrusted.example');

    await expect(
      controller.loginForWeb(
        { email: 'person@example.com', password: 'secure-password', remember: false },
        request as unknown as Request,
        response as unknown as Response,
      ),
    ).rejects.toThrow('origin yang diizinkan');
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('keeps the remember preference when rotating a web refresh cookie', async () => {
    request.cookies = { tensiku_refresh: 'refresh-token' };
    auth.refresh.mockResolvedValue({
      user: { id: 'user-id' },
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      rememberSession: true,
    });

    const result = await controller.refreshForWeb(
      request as unknown as Request,
      response as unknown as Response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'tensiku_refresh',
      'new-refresh-token',
      expect.objectContaining({ maxAge: 30 * 24 * 60 * 60 * 1000 }),
    );
    expect(result).not.toHaveProperty('refreshToken');
  });
});

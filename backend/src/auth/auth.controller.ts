import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard, type AuthenticatedRequest } from './auth.guard.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { getCorsOrigins } from '../cors-origins.js';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('auth/register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(@Body() input: RegisterDto) {
    return this.auth.register(input);
  }

  @Post('auth/web/register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async registerForWeb(
    @Body() input: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertWebOrigin(request);
    const session = await this.auth.register(input);
    response.cookie(
      'tensiku_refresh',
      session.refreshToken,
      this.cookieOptions(input.remember === true),
    );
    return this.webSessionResponse(session);
  }

  @Post('auth/login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() input: LoginDto) {
    return this.auth.login(input);
  }

  @Post('auth/web/login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async loginForWeb(
    @Body() input: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertWebOrigin(request);
    const session = await this.auth.login(input);
    response.cookie(
      'tensiku_refresh',
      session.refreshToken,
      this.cookieOptions(input.remember === true),
    );
    return this.webSessionResponse(session);
  }

  @Post('auth/refresh')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  refresh(@Body() input: RefreshDto) {
    return this.auth.refresh(input.refreshToken);
  }

  @Post('auth/web/refresh')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async refreshForWeb(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertWebOrigin(request);
    const refreshToken = request.cookies?.tensiku_refresh;
    if (typeof refreshToken !== 'string') {
      throw new UnauthorizedException(
        'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.',
      );
    }

    try {
      const session = await this.auth.refresh(refreshToken);
      response.cookie(
        'tensiku_refresh',
        session.refreshToken,
        this.cookieOptions(session.rememberSession),
      );
      return this.webSessionResponse(session);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        response.clearCookie('tensiku_refresh', this.cookieOptions(false));
      }
      throw error;
    }
  }

  @Post('auth/web/logout')
  @HttpCode(HttpStatus.OK)
  logoutForWeb(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertWebOrigin(request);
    response.clearCookie('tensiku_refresh', this.cookieOptions(false));
    return { message: 'Sesi telah dihapus.' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.auth.getProfile(request.user.id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() input: UpdateProfileDto,
  ) {
    return this.auth.updateProfile(request.user.id, input);
  }

  @Delete('me')
  @UseGuards(JwtAuthGuard)
  deleteAccount(@Req() request: AuthenticatedRequest) {
    return this.auth.deleteAccount(request.user.id);
  }

  private assertWebOrigin(request: Request): void {
    const origin = request.get('origin');
    if (!origin || !getCorsOrigins().includes(origin)) {
      throw new ForbiddenException(
        'Permintaan web tidak berasal dari origin yang diizinkan.',
      );
    }
  }

  private cookieOptions(remember: boolean): CookieOptions {
    const production = process.env.NODE_ENV === 'production';
    return {
      httpOnly: true,
      secure: production,
      sameSite: production ? 'none' : 'lax',
      path: '/api/v1/auth/web',
      ...(remember ? { maxAge: 30 * 24 * 60 * 60 * 1000 } : {}),
    };
  }

  private webSessionResponse(session: {
    user: unknown;
    accessToken: string;
    tokenType: string;
    expiresIn: number;
  }) {
    return {
      user: session.user,
      accessToken: session.accessToken,
      tokenType: session.tokenType,
      expiresIn: session.expiresIn,
    };
  }
}

import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type { JwtPayload } from './auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import { normalizeWhatsappNumber } from './whatsapp.js';

const publicUserSelect = {
  id: true,
  email: true,
  whatsapp: true,
  name: true,
  birthYear: true,
  gender: true,
  consentedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterDto) {
    if (!input.consent) {
      throw new UnprocessableEntityException(
        'Untuk membuat akun, persetujuan pengolahan data kesehatan wajib diberikan.',
      );
    }
    if (!input.name.trim()) {
      throw new UnprocessableEntityException('Nama wajib diisi.');
    }
    this.validatePasswordLength(input.password);
    const email = input.email.trim().toLowerCase();
    const whatsapp = normalizeWhatsappNumber(input.whatsapp);
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          whatsapp,
          passwordHash: await bcrypt.hash(input.password, 12),
          name: input.name.trim(),
          birthYear: input.birthYear,
          gender: input.gender,
          consentedAt: new Date(),
        },
        select: publicUserSelect,
      });
      const rememberSession = input.remember === true;
      return {
        user,
        ...(await this.issueTokens(user.id, user.email, rememberSession)),
        rememberSession,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Email atau nomor WhatsApp tersebut sudah terdaftar.',
        );
      }
      throw error;
    }
  }

  async login(input: LoginDto) {
    this.validatePasswordLength(input.password);
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
    });
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Email atau kata sandi tidak sesuai.');
    }
    const { passwordHash: _passwordHash, ...safeUser } = user;
    const rememberSession = input.remember === true;
    return {
      user: safeUser,
      ...(await this.issueTokens(user.id, user.email, rememberSession)),
      rememberSession,
    };
  }

  async refresh(refreshToken: string) {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      if (payload.typ !== 'refresh' || !payload.sub || !payload.email) {
        throw new Error('Invalid refresh token');
      }
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: publicUserSelect,
      });
      if (!user) {
        throw new Error('User no longer exists');
      }
      const rememberSession = payload.rememberSession === true;
      return {
        user,
        ...(await this.issueTokens(user.id, user.email, rememberSession)),
        rememberSession,
      };
    } catch {
      throw new UnauthorizedException(
        'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.',
      );
    }
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });
    if (!user) {
      throw new UnauthorizedException('Akun tidak ditemukan.');
    }
    return user;
  }

  async updateProfile(
    userId: string,
    input: {
      name?: string;
      whatsapp?: string;
      birthYear?: number | null;
      gender?: string | null;
    },
  ) {
    if (input.name !== undefined && !input.name.trim()) {
      throw new UnprocessableEntityException('Nama wajib diisi.');
    }
    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: {
          ...(input.name === undefined ? {} : { name: input.name.trim() }),
          ...(input.whatsapp === undefined
            ? {}
            : { whatsapp: normalizeWhatsappNumber(input.whatsapp) }),
          ...(input.birthYear === undefined
            ? {}
            : { birthYear: input.birthYear }),
          ...(input.gender === undefined ? {} : { gender: input.gender }),
        },
        select: publicUserSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Nomor WhatsApp tersebut sudah terdaftar.');
      }
      throw error;
    }
  }

  async deleteAccount(userId: string): Promise<{ message: string }> {
    await this.prisma.user.delete({ where: { id: userId } });
    return { message: 'Akun dan seluruh data Anda telah dihapus.' };
  }

  private async issueTokens(
    userId: string,
    email: string,
    rememberSession: boolean,
  ) {
    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    return {
      accessToken: await this.jwt.signAsync(
        { sub: userId, email, typ: 'access' },
        { secret: accessSecret, expiresIn: '15m' },
      ),
      refreshToken: await this.jwt.signAsync(
        { sub: userId, email, typ: 'refresh', rememberSession },
        { secret: refreshSecret, expiresIn: '30d' },
      ),
      tokenType: 'Bearer',
      expiresIn: 900,
    };
  }

  private validatePasswordLength(password: string): void {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnprocessableEntityException('Kata sandi maksimal 72 byte.');
    }
  }
}

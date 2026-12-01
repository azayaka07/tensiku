import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateMedicationDto } from './dto/create-medication.dto.js';
import type { UpdateMedicationDto } from './dto/update-medication.dto.js';
import type { CreateMedicationLogDto } from './dto/create-medication-log.dto.js';
import { calculateAdherence } from './adherence.js';

function validateTimes(times: string[]): void {
  if (new Set(times).size !== times.length) {
    throw new UnprocessableEntityException(
      'Jadwal minum tidak boleh berulang.',
    );
  }
}

function rangeStart(range: '7d' | '30d' | '3m', until: Date): Date {
  const from = new Date(until);
  if (range === '3m') from.setUTCMonth(from.getUTCMonth() - 3);
  else from.setUTCDate(from.getUTCDate() - (range === '7d' ? 7 : 30));
  return from;
}

@Injectable()
export class MedicationsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, input: CreateMedicationDto) {
    if (!input.name.trim() || !input.strength.trim()) {
      throw new UnprocessableEntityException(
        'Nama dan kekuatan obat wajib diisi.',
      );
    }
    validateTimes(input.times);
    return this.prisma.medication.create({
      data: {
        userId,
        name: input.name.trim(),
        strength: input.strength.trim(),
        times: input.times,
      },
    });
  }

  list(userId: string) {
    return this.prisma.medication.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(userId: string, id: string, input: UpdateMedicationDto) {
    const medication = await this.prisma.medication.findFirst({
      where: { id, userId },
    });
    if (!medication) throw new NotFoundException('Obat tidak ditemukan.');
    if (
      (input.name !== undefined && !input.name.trim()) ||
      (input.strength !== undefined && !input.strength.trim())
    ) {
      throw new UnprocessableEntityException(
        'Nama dan kekuatan obat wajib diisi.',
      );
    }
    if (input.times) validateTimes(input.times);
    return this.prisma.medication.update({
      where: { id, userId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name.trim() }),
        ...(input.strength === undefined
          ? {}
          : { strength: input.strength.trim() }),
        ...(input.times === undefined ? {} : { times: input.times }),
        ...(input.active === undefined ? {} : { active: input.active }),
      },
    });
  }

  async delete(userId: string, id: string): Promise<{ message: string }> {
    const result = await this.prisma.medication.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0)
      throw new NotFoundException('Obat tidak ditemukan.');
    return { message: 'Obat berhasil dihapus.' };
  }

  async createLog(userId: string, input: CreateMedicationLogDto) {
    const medication = await this.prisma.medication.findFirst({
      where: { id: input.medicationId, userId },
      select: { id: true, times: true },
    });
    if (!medication) throw new NotFoundException('Obat tidak ditemukan.');
    const scheduledAt = new Date(input.scheduledAt);
    const time = `${String(scheduledAt.getUTCHours()).padStart(2, '0')}:${String(scheduledAt.getUTCMinutes()).padStart(2, '0')}`;
    if (!medication.times.includes(time)) {
      throw new UnprocessableEntityException(
        'Waktu tersebut bukan jadwal obat yang terdaftar.',
      );
    }
    try {
      return await this.prisma.medicationLog.create({
        data: {
          medicationId: medication.id,
          scheduledAt,
          status: input.status,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Status untuk jadwal ini sudah pernah dicatat.',
        );
      }
      throw error;
    }
  }

  async adherence(userId: string, range: '7d' | '30d' | '3m') {
    const until = new Date();
    const from = rangeStart(range, until);
    const medications = await this.prisma.medication.findMany({
      where: { userId, createdAt: { lte: until } },
      select: {
        times: true,
        createdAt: true,
        logs: {
          where: { scheduledAt: { gte: from, lte: until } },
          select: { scheduledAt: true, status: true },
        },
      },
    });
    const doses: Array<{ status: 'TAKEN' | 'MISSED' | null }> = [];
    for (const medication of medications) {
      const bySchedule = new Map<number, 'TAKEN' | 'MISSED'>();
      for (const log of medication.logs) {
        if (log.status === 'TAKEN' || log.status === 'MISSED') {
          bySchedule.set(log.scheduledAt.getTime(), log.status);
        }
      }
      const firstDay = new Date(
        Math.max(medication.createdAt.getTime(), from.getTime()),
      );
      firstDay.setUTCHours(0, 0, 0, 0);
      for (
        const day = new Date(firstDay);
        day <= until;
        day.setUTCDate(day.getUTCDate() + 1)
      ) {
        for (const time of medication.times) {
          const [hourText, minuteText] = time.split(':');
          const scheduledAt = new Date(day);
          scheduledAt.setUTCHours(Number(hourText), Number(minuteText), 0, 0);
          if (
            scheduledAt < medication.createdAt ||
            scheduledAt > until ||
            scheduledAt < from
          )
            continue;
          doses.push({ status: bySchedule.get(scheduledAt.getTime()) ?? null });
        }
      }
    }
    return calculateAdherence(doses, range);
  }

  async today(userId: string) {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    const medications = await this.prisma.medication.findMany({
      where: { userId, active: true, createdAt: { lt: end } },
      select: {
        id: true,
        name: true,
        strength: true,
        times: true,
        logs: {
          where: { scheduledAt: { gte: start, lt: end } },
          select: { scheduledAt: true, status: true },
        },
      },
    });
    return medications.flatMap((medication) =>
      medication.times.map((time) => {
        const [hourText, minuteText] = time.split(':');
        const scheduledAt = new Date(start);
        scheduledAt.setUTCHours(Number(hourText), Number(minuteText), 0, 0);
        const log = medication.logs.find(
          (entry) => entry.scheduledAt.getTime() === scheduledAt.getTime(),
        );
        return {
          medicationId: medication.id,
          name: medication.name,
          strength: medication.strength,
          scheduledAt,
          status: log?.status ?? 'PENDING',
        };
      }),
    );
  }
}

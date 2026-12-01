import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateBpRecordDto } from './dto/create-bp-record.dto.js';
import { classifyBloodPressure } from './bp-classification.js';

@Injectable()
export class BloodPressureService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateBpRecordDto) {
    if (input.diastolic >= input.systolic) {
      throw new UnprocessableEntityException(
        'Tekanan diastolik harus lebih rendah dari sistolik.',
      );
    }
    const hasSevereSymptoms = input.hasSevereSymptoms ?? false;
    const result = classifyBloodPressure(
      input.systolic,
      input.diastolic,
      hasSevereSymptoms,
    );
    const record = await this.prisma.bloodPressureRecord.create({
      data: {
        userId,
        measuredAt: new Date(input.measuredAt),
        systolic: input.systolic,
        diastolic: input.diastolic,
        pulse: input.pulse,
        note: input.note,
        hasSevereSymptoms,
        category: result.category,
      },
    });
    return { ...record, message: result.message, danger: result.danger };
  }

  list(userId: string, from?: string, to?: string) {
    const measuredAt: { gte?: Date; lte?: Date } = {};
    if (from) measuredAt.gte = new Date(from);
    if (to) measuredAt.lte = new Date(to);
    if (from && to && new Date(from) > new Date(to)) {
      throw new UnprocessableEntityException(
        'Tanggal awal harus sebelum tanggal akhir.',
      );
    }
    return this.prisma.bloodPressureRecord.findMany({
      where: {
        userId,
        ...(Object.keys(measuredAt).length > 0 ? { measuredAt } : {}),
      },
      orderBy: { measuredAt: 'desc' },
    });
  }

  async summary(userId: string, range: '7d' | '30d' | '3m') {
    const until = new Date();
    const from = new Date(until);
    if (range === '3m') from.setMonth(from.getMonth() - 3);
    else from.setDate(from.getDate() - (range === '7d' ? 7 : 30));
    const records = await this.prisma.bloodPressureRecord.findMany({
      where: { userId, measuredAt: { gte: from, lte: until } },
      orderBy: { measuredAt: 'asc' },
      select: {
        id: true,
        measuredAt: true,
        systolic: true,
        diastolic: true,
        category: true,
      },
    });
    const count = records.length;
    return {
      range,
      average: count
        ? {
            systolic: Math.round(
              records.reduce((sum, record) => sum + record.systolic, 0) / count,
            ),
            diastolic: Math.round(
              records.reduce((sum, record) => sum + record.diastolic, 0) /
                count,
            ),
          }
        : null,
      highest: count
        ? records.reduce((highest, record) =>
            record.systolic > highest.systolic ? record : highest,
          )
        : null,
      points: records,
    };
  }
}

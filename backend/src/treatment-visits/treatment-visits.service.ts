import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTreatmentVisitDto } from './dto/create-treatment-visit.dto.js';

@Injectable()
export class TreatmentVisitsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateTreatmentVisitDto) {
    if ((input.systolic === undefined) !== (input.diastolic === undefined)) {
      throw new UnprocessableEntityException(
        'Isi tekanan sistolik dan diastolik bersama-sama.',
      );
    }
    if (
      input.systolic !== undefined &&
      input.diastolic !== undefined &&
      input.diastolic >= input.systolic
    ) {
      throw new UnprocessableEntityException(
        'Tekanan diastolik harus lebih rendah dari sistolik.',
      );
    }

    const medications = input.medications.map((medication) => {
      const name = medication.name.trim();
      if (!name) {
        throw new UnprocessableEntityException('Nama obat wajib diisi.');
      }
      if (
        medication.changeType === 'REPLACED' &&
        !medication.previousName?.trim()
      ) {
        throw new UnprocessableEntityException(
          'Nama obat sebelumnya wajib diisi untuk perubahan obat.',
        );
      }
      if (
        (medication.changeType === 'DOSE_INCREASED' ||
          medication.changeType === 'DOSE_REDUCED') &&
        !medication.previousDosage?.trim()
      ) {
        throw new UnprocessableEntityException(
          'Dosis sebelumnya wajib diisi untuk perubahan dosis.',
        );
      }
      return {
        name,
        strength: medication.strength?.trim() || null,
        dosage: medication.dosage?.trim() || null,
        changeType: medication.changeType,
        previousName: medication.previousName?.trim() || null,
        previousDosage: medication.previousDosage?.trim() || null,
      };
    });

    return this.prisma.treatmentVisit.create({
      data: {
        userId,
        visitedAt: new Date(input.visitedAt),
        clinic: input.clinic?.trim() || null,
        clinician: input.clinician?.trim() || null,
        systolic: input.systolic,
        diastolic: input.diastolic,
        note: input.note?.trim() || null,
        medications: { create: medications },
      },
      include: { medications: true },
    });
  }

  list(userId: string) {
    return this.prisma.treatmentVisit.findMany({
      where: { userId },
      include: { medications: true },
      orderBy: { visitedAt: 'desc' },
    });
  }

  async delete(userId: string, id: string): Promise<{ message: string }> {
    const result = await this.prisma.treatmentVisit.deleteMany({
      where: { id, userId },
    });
    if (!result.count) {
      throw new NotFoundException('Catatan kunjungan tidak ditemukan.');
    }
    return { message: 'Catatan kunjungan berhasil dihapus.' };
  }
}

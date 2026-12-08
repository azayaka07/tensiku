import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTreatmentVisitDto } from './dto/create-treatment-visit.dto.js';
import { TreatmentVisitsService } from './treatment-visits.service.js';

describe('TreatmentVisitsService', () => {
  const prisma = {
    treatmentVisit: {
      create: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  let service: TreatmentVisitsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new TreatmentVisitsService(prisma as unknown as PrismaService);
  });

  it('creates a visit with its medication snapshots owned by the user', async () => {
    prisma.treatmentVisit.create.mockResolvedValue({ id: 'visit-id' });
    const input: CreateTreatmentVisitDto = {
      visitedAt: '2026-12-09T08:00:00.000Z',
      clinic: 'Puskesmas',
      clinician: 'Dokter',
      systolic: 145,
      diastolic: 92,
      note: 'Kontrol rutin',
      medications: [
        {
          name: 'Amlodipine',
          dosage: '1 tablet per hari',
          changeType: 'DOSE_INCREASED',
          previousDosage: '1/2 tablet per hari',
        },
      ],
    };

    await service.create('user-id', input);

    expect(prisma.treatmentVisit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-id',
        clinic: 'Puskesmas',
        systolic: 145,
        medications: {
          create: [
            expect.objectContaining({
              name: 'Amlodipine',
              changeType: 'DOSE_INCREASED',
              previousDosage: '1/2 tablet per hari',
            }),
          ],
        },
      }),
      include: { medications: true },
    });
  });

  it('requires both blood-pressure values or neither', async () => {
    await expect(
      service.create('user-id', {
        visitedAt: '2026-12-09T08:00:00.000Z',
        systolic: 145,
        medications: [],
      }),
    ).rejects.toThrow('Isi tekanan sistolik dan diastolik bersama-sama.');
    expect(prisma.treatmentVisit.create).not.toHaveBeenCalled();
  });

  it('requires previous medication details when recording a replacement', async () => {
    await expect(
      service.create('user-id', {
        visitedAt: '2026-12-09T08:00:00.000Z',
        medications: [
          { name: 'Amlodipine', changeType: 'REPLACED' },
        ],
      }),
    ).rejects.toThrow('Nama obat sebelumnya wajib diisi');
    expect(prisma.treatmentVisit.create).not.toHaveBeenCalled();
  });

  it('requires the prior dosage for a recorded dose change', async () => {
    await expect(
      service.create('user-id', {
        visitedAt: '2026-12-09T08:00:00.000Z',
        medications: [
          { name: 'Amlodipine', changeType: 'DOSE_REDUCED' },
        ],
      }),
    ).rejects.toThrow('Dosis sebelumnya wajib diisi');
    expect(prisma.treatmentVisit.create).not.toHaveBeenCalled();
  });

  it('lists only the requested user visits, newest first', async () => {
    prisma.treatmentVisit.findMany.mockResolvedValue([]);

    await service.list('user-id');

    expect(prisma.treatmentVisit.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
      include: { medications: true },
      orderBy: { visitedAt: 'desc' },
    });
  });

  it('does not report success when the visit does not belong to the user', async () => {
    prisma.treatmentVisit.deleteMany.mockResolvedValue({ count: 0 });

    await expect(service.delete('other-user', 'visit-id')).rejects.toThrow(
      'Catatan kunjungan tidak ditemukan.',
    );
    expect(prisma.treatmentVisit.deleteMany).toHaveBeenCalledWith({
      where: { id: 'visit-id', userId: 'other-user' },
    });
  });
});

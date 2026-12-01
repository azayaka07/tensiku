import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { BloodPressureService } from './blood-pressure.service.js';

describe('BloodPressureService', () => {
  it('rejects diastolic values at or above systolic before saving', async () => {
    const prisma = { bloodPressureRecord: { create: vi.fn() } };
    const service = new BloodPressureService(
      prisma as unknown as PrismaService,
    );
    await expect(
      service.create('owner-id', {
        measuredAt: new Date().toISOString(),
        systolic: 120,
        diastolic: 120,
      }),
    ).rejects.toThrow('Tekanan diastolik harus lebih rendah');
    expect(prisma.bloodPressureRecord.create).not.toHaveBeenCalled();
  });
});

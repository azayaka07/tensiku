import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateMedicationDto } from './dto/create-medication.dto.js';

describe('CreateMedicationDto', () => {
  it('rejects schedules that do not use 24-hour HH:mm', async () => {
    const input = Object.assign(new CreateMedicationDto(), {
      name: 'Obat',
      strength: '5 mg',
      times: ['7:00'],
    });
    expect(await validate(input)).not.toHaveLength(0);
  });
});

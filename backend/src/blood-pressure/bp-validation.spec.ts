import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateBpRecordDto } from './dto/create-bp-record.dto.js';

describe('CreateBpRecordDto', () => {
  it('rejects measurements outside the documented input ranges', async () => {
    const input = Object.assign(new CreateBpRecordDto(), {
      measuredAt: new Date().toISOString(),
      systolic: 49,
      diastolic: 20,
      pulse: 251,
    });
    expect(await validate(input)).not.toHaveLength(0);
  });
});

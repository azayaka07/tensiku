import { describe, expect, it } from 'vitest';
import { calculateAdherence } from './adherence.js';

describe('calculateAdherence', () => {
  it('counts expected doses with missing logs as pending, not taken', () => {
    expect(
      calculateAdherence(
        [
          { status: 'TAKEN' },
          { status: 'MISSED' },
          { status: null },
          { status: null },
        ],
        '7d',
      ),
    ).toEqual({
      range: '7d',
      scheduled: 4,
      taken: 1,
      missed: 1,
      pending: 2,
      percentage: 25,
    });
  });

  it('returns zero adherence when no doses were scheduled', () => {
    expect(calculateAdherence([]).percentage).toBe(0);
  });
});

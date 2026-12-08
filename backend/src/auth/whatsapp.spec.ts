import { describe, expect, it } from 'vitest';
import { normalizeWhatsappNumber } from './whatsapp.js';

describe('normalizeWhatsappNumber', () => {
  it.each([
    ['0812 3456 7890', '+6281234567890'],
    ['6281234567890', '+6281234567890'],
    ['+1 (202) 555-0123', '+12025550123'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeWhatsappNumber(input)).toBe(expected);
  });

  it('rejects numbers that cannot be represented as international numbers', () => {
    expect(() => normalizeWhatsappNumber('nomor tidak valid')).toThrow(
      'nomor WhatsApp yang valid',
    );
  });
});

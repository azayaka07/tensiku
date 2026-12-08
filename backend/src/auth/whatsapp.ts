import { UnprocessableEntityException } from '@nestjs/common';

export function normalizeWhatsappNumber(value: string): string {
  let number = value.replace(/[\s().-]/g, '');
  if (number.startsWith('00')) number = `+${number.slice(2)}`;
  else if (number.startsWith('0')) number = `+62${number.slice(1)}`;
  else if (number.startsWith('62')) number = `+${number}`;

  if (!/^\+[1-9]\d{7,14}$/.test(number)) {
    throw new UnprocessableEntityException(
      'Masukkan nomor WhatsApp yang valid, termasuk kode negara.',
    );
  }
  return number;
}

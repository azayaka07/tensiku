export const BP_THRESHOLDS = {
  normal: { systolicMax: 129, diastolicMax: 84 },
  elevated: { systolicMin: 130, diastolicMin: 85 },
  hypertension: { systolicMin: 140, diastolicMin: 90 },
  danger: { systolicMin: 180, diastolicMin: 120 },
} as const; // TODO: konfirmasi pedoman

export type BpCategory = 'NORMAL' | 'NORMAL_TINGGI' | 'HIPERTENSI' | 'BAHAYA';

export interface BpClassification {
  category: BpCategory;
  message: string;
  danger: boolean;
}

const categoryRank: Record<BpCategory, number> = {
  NORMAL: 0,
  NORMAL_TINGGI: 1,
  HIPERTENSI: 2,
  BAHAYA: 3,
};

function systolicCategory(value: number): BpCategory {
  if (value >= BP_THRESHOLDS.danger.systolicMin) return 'BAHAYA';
  if (value >= BP_THRESHOLDS.hypertension.systolicMin) return 'HIPERTENSI';
  if (value >= BP_THRESHOLDS.elevated.systolicMin) return 'NORMAL_TINGGI';
  return 'NORMAL';
}

function diastolicCategory(value: number): BpCategory {
  if (value >= BP_THRESHOLDS.danger.diastolicMin) return 'BAHAYA';
  if (value >= BP_THRESHOLDS.hypertension.diastolicMin) return 'HIPERTENSI';
  if (value >= BP_THRESHOLDS.elevated.diastolicMin) return 'NORMAL_TINGGI';
  return 'NORMAL';
}

const messages: Record<BpCategory, string> = {
  NORMAL: 'Hasil berada pada rentang normal. Lanjutkan pola hidup sehat.',
  NORMAL_TINGGI:
    'Hasil sedikit meningkat. Jaga pola hidup sehat dan pantau tekanan darah.',
  HIPERTENSI:
    'Hasil tinggi. Ikuti obat sesuai resep dan konsultasikan dengan tenaga kesehatan.',
  BAHAYA:
    'Tekanan darah sangat tinggi atau ada gejala berat. Segera ke IGD atau hubungi layanan darurat.',
};

export function classifyBloodPressure(
  systolic: number,
  diastolic: number,
  hasSevereSymptoms = false,
): BpClassification {
  const systolicResult = systolicCategory(systolic);
  const diastolicResult = diastolicCategory(diastolic);
  const selected =
    categoryRank[systolicResult] >= categoryRank[diastolicResult]
      ? systolicResult
      : diastolicResult;
  const category: BpCategory =
    hasSevereSymptoms || selected === 'BAHAYA' ? 'BAHAYA' : selected;
  return {
    category,
    message: messages[category],
    danger: category === 'BAHAYA',
  };
}

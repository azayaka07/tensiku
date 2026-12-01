export type MedicationLogStatus = 'TAKEN' | 'MISSED';

export interface ScheduledDose {
  status: MedicationLogStatus | null;
}

export interface AdherenceSummary {
  range: string;
  scheduled: number;
  taken: number;
  missed: number;
  pending: number;
  percentage: number;
}

export function calculateAdherence(
  doses: readonly ScheduledDose[],
  range = '7d',
): AdherenceSummary {
  const taken = doses.filter((dose) => dose.status === 'TAKEN').length;
  const missed = doses.filter((dose) => dose.status === 'MISSED').length;
  const scheduled = doses.length;
  return {
    range,
    scheduled,
    taken,
    missed,
    pending: scheduled - taken - missed,
    percentage: scheduled === 0 ? 0 : Math.round((taken / scheduled) * 100),
  };
}

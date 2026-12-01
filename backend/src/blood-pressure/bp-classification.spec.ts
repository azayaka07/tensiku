import { describe, expect, it } from 'vitest';
import { classifyBloodPressure } from './bp-classification.js';

describe('classifyBloodPressure', () => {
  it('classifies normal and elevated threshold boundaries', () => {
    expect(classifyBloodPressure(129, 84).category).toBe('NORMAL');
    expect(classifyBloodPressure(130, 84).category).toBe('NORMAL_TINGGI');
    expect(classifyBloodPressure(129, 85).category).toBe('NORMAL_TINGGI');
  });

  it('selects the higher category when systolic and diastolic differ', () => {
    expect(classifyBloodPressure(140, 80).category).toBe('HIPERTENSI');
    expect(classifyBloodPressure(130, 90).category).toBe('HIPERTENSI');
  });

  it('marks danger at either danger threshold, including the boundary', () => {
    expect(classifyBloodPressure(180, 70).category).toBe('BAHAYA');
    expect(classifyBloodPressure(120, 120).category).toBe('BAHAYA');
    expect(classifyBloodPressure(179, 119).category).toBe('HIPERTENSI');
  });

  it('marks severe symptoms as danger and gives the emergency message', () => {
    const result = classifyBloodPressure(120, 80, true);
    expect(result.category).toBe('BAHAYA');
    expect(result.danger).toBe(true);
    expect(result.message).toContain('Segera ke IGD');
  });
});

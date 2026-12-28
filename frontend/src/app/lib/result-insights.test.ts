import { describe, expect, it } from 'vitest';
import {
  buildDpsDistributionSummary,
  calculateMeaningfulDifferenceThreshold,
  classifyDpsDifference,
} from './result-insights';

describe('result insights calculations', () => {
  it('builds estimated percentiles and a confidence interval from sim metadata', () => {
    const summary = buildDpsDistributionSummary(1000, 1, 10_000);

    expect(summary).not.toBeNull();
    expect(summary?.iterations).toBe(10_000);
    expect(summary?.standardError).toBe(1);
    expect(summary?.standardDeviation).toBe(100);
    expect(summary?.confidenceInterval?.low).toBeCloseTo(998.04, 2);
    expect(summary?.confidenceInterval?.high).toBeCloseTo(1001.96, 2);
    expect(summary?.percentiles.p50).toBe(1000);
    expect(summary?.percentiles.p95).toBeCloseTo(1164.485, 2);
    expect(summary?.points).toHaveLength(41);
  });

  it('does not invent a run-to-run spread without enough iterations', () => {
    expect(buildDpsDistributionSummary(1000, 100, 1)).toBeNull();
  });

  it('uses a conservative threshold for comparing two simulated means', () => {
    // SimC reports the error of the mean, so the iteration count is already accounted for.
    const threshold = calculateMeaningfulDifferenceThreshold(100);

    expect(threshold).toBeCloseTo(277.19, 1);
    expect(classifyDpsDifference(300, threshold)).toBe('meaningful');
    expect(classifyDpsDifference(-200, threshold)).toBe('within-noise');
    expect(classifyDpsDifference(100, null)).toBe('unknown');
  });

  it('widens the threshold for a result that ran fewer iterations', () => {
    expect(calculateMeaningfulDifferenceThreshold(30, 40)).toBeCloseTo(98, 1);
    expect(calculateMeaningfulDifferenceThreshold(100, 0)).toBeCloseTo(277.19, 1);
  });
});

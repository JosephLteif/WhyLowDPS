export interface DpsPercentiles {
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export interface DpsDistributionPoint {
  dps: number;
  density: number;
}

export interface DpsDistributionSummary {
  mean: number;
  standardDeviation: number;
  iterations: number;
  standardError: number;
  confidenceHalfWidth: number;
  confidenceInterval: { low: number; high: number };
  percentiles: DpsPercentiles;
  points: DpsDistributionPoint[];
}

export type DpsDifferenceStatus = 'meaningful' | 'within-noise' | 'unknown';

const Z_95 = 1.96;
const NORMAL_QUANTILES: DpsPercentiles = {
  p5: -1.6448536269514722,
  p25: -0.6744897501960817,
  p50: 0,
  p75: 0.6744897501960817,
  p95: 1.6448536269514722,
};

function finiteNumber(value: number | undefined): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

/**
 * SimC reports how precise the average is (`mean_std_dev`), not how much single pulls vary. The
 * spread between pulls is that error multiplied by the square root of the iteration count.
 */
export function buildDpsDistributionSummary(
  meanInput: number | undefined,
  standardErrorInput: number | undefined,
  iterationsInput?: number
): DpsDistributionSummary | null {
  const mean = finiteNumber(meanInput);
  if (mean == null || mean < 0) return null;

  const rawIterations = finiteNumber(iterationsInput);
  if (rawIterations == null || rawIterations < 2) return null;
  const iterations = Math.floor(rawIterations);
  const standardError = Math.max(0, finiteNumber(standardErrorInput) || 0);
  const standardDeviation = standardError * Math.sqrt(iterations);
  const confidenceHalfWidth = Z_95 * standardError;

  const percentiles = {
    p5: mean + NORMAL_QUANTILES.p5 * standardDeviation,
    p25: mean + NORMAL_QUANTILES.p25 * standardDeviation,
    p50: mean,
    p75: mean + NORMAL_QUANTILES.p75 * standardDeviation,
    p95: mean + NORMAL_QUANTILES.p95 * standardDeviation,
  };

  const points: DpsDistributionPoint[] = [];
  if (standardDeviation > 0) {
    for (let index = 0; index <= 40; index += 1) {
      const z = -3 + (index / 40) * 6;
      points.push({
        dps: mean + z * standardDeviation,
        density: Math.exp(-0.5 * z * z),
      });
    }
  }

  return {
    mean,
    standardDeviation,
    iterations,
    standardError,
    confidenceHalfWidth,
    confidenceInterval: { low: mean - confidenceHalfWidth, high: mean + confidenceHalfWidth },
    percentiles,
    points,
  };
}

/**
 * The smallest difference between two sims that is unlikely to be chance (95%).
 *
 * Combinations that drop out in an early stage ran fewer iterations, so their
 * own error can be much larger than the one of the equipped gear. Without it,
 * both sides count as equally precise.
 */
export function calculateMeaningfulDifferenceThreshold(
  baseErrorInput: number | undefined,
  otherErrorInput?: number
): number | null {
  const baseError = finiteNumber(baseErrorInput);
  if (baseError == null || baseError <= 0) return null;
  const otherError = finiteNumber(otherErrorInput) || baseError;
  return Z_95 * Math.hypot(baseError, otherError);
}

export function classifyDpsDifference(
  deltaInput: number | undefined,
  threshold: number | null
): DpsDifferenceStatus {
  const delta = finiteNumber(deltaInput);
  if (delta == null || threshold == null) return 'unknown';
  return Math.abs(delta) >= threshold ? 'meaningful' : 'within-noise';
}

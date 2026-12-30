import { OWN_DPS, type DpsMetric } from './dps-metric';
import { calculateMeaningfulDifferenceThreshold, classifyDpsDifference } from './result-insights';

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

/**
 * How many alternatives came out ahead. The counts ignore the margin of error, so it says what
 * simmed higher and not what is better.
 */
export function summarizeOutcome({
  simType,
  upgrades,
  downgrades,
}: {
  simType?: string | null;
  upgrades: number;
  downgrades: number;
}): string {
  const total = upgrades + downgrades;
  if (total === 0) return '';
  if (simType === 'droptimizer') {
    return upgrades === 0
      ? 'No drop simmed higher'
      : `${upgrades} of ${pluralize(total, 'drop')} simmed higher`;
  }
  return upgrades === 0
    ? 'Current gear simmed highest'
    : `${upgrades} of ${pluralize(total, 'combination')} simmed higher`;
}

/** An item the best result wears instead of the equipped one. */
export interface GearChange {
  slot: string;
  item_id: number;
  name: string;
  ilevel: number;
  bonus_ids: number[];
  enchant_id: number;
  gem_id: number;
  replaces?: { name: string; ilevel: number } | null;
}

export interface BestResult {
  dps: number;
  dps_error?: number | null;
  base_dps: number;
  base_dps_error?: number | null;
  changes?: GearChange[];
  /** Set when the best result uses other talents or traits than the current setup. */
  talent_build?: string | null;
  expansion_traits?: string | null;
}

export type BestGain =
  { kind: 'gain'; percent: string; label: string } | { kind: 'keep' | 'close'; label: string };

const BEST_LABELS: Record<string, string> = {
  top_gear: 'best set',
  top_gear_exact_stats: 'best set',
  droptimizer: 'best drop',
};

/** What a finished comparison is worth, by the same margin of error rule as the results page. */
export function summarizeBestGain(
  best: BestResult,
  simType?: string | null,
  metric: DpsMetric = OWN_DPS
): BestGain {
  const delta = best.dps - best.base_dps;
  if (delta <= 0) return { kind: 'keep', label: 'Current gear is best' };

  const margin = calculateMeaningfulDifferenceThreshold(
    best.base_dps_error ?? undefined,
    best.dps_error ?? undefined
  );
  if (classifyDpsDifference(delta, margin) === 'within-noise') {
    return { kind: 'close', label: 'Too close to call' };
  }
  const percent = best.base_dps > 0 ? (delta / best.base_dps) * 100 : 0;
  return {
    kind: 'gain',
    percent: `+${percent.toFixed(percent < 0.1 ? 2 : metric.percentDigits)}%`,
    label: BEST_LABELS[simType ?? ''] ?? 'best option',
  };
}

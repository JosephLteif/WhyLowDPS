import type { ResultItem, TopGearResult } from './types';
import { calculateMeaningfulDifferenceThreshold, classifyDpsDifference } from './result-insights';
import { pluralize } from './result-summary';

export interface DropVerdict {
  kind: 'upgrade' | 'keep' | 'close' | 'none';
  title: string;
  detail: string;
  /** DPS difference of the best drop against the equipped gear. */
  delta: number;
  percent: number;
  /** Differences from the equipped gear below this can be chance. */
  margin: number | null;
}

interface DropVerdictInput {
  results: TopGearResult[];
  baseDps: number;
  dpsError?: number;
  /** Looks up a display name for results that only carry an item id. */
  itemName?: (item: ResultItem) => string | undefined;
}

function formatDps(value: number): string {
  return `${Math.round(Math.abs(value)).toLocaleString()} DPS`;
}

function upgradeTitle(result: TopGearResult, itemName: DropVerdictInput['itemName']): string {
  const drop = result.items.find((item) => !item.is_kept && item.item_id > 0);
  const name = drop && (itemName?.(drop) || drop.name);
  return name ? `Best drop: ${name}` : 'These drops have an upgrade';
}

/** Says whether a list of possible drops holds an upgrade, and which one is best. */
export function getDropVerdict({
  results,
  baseDps,
  dpsError,
  itemName,
}: DropVerdictInput): DropVerdict {
  const [best, ...others] = results
    .filter((result) => result.delta !== 0)
    .sort((a, b) => b.delta - a.delta);
  if (!best) {
    return {
      kind: 'none',
      title: 'No difference found',
      detail: 'No drop gave a different result from your current gear.',
      delta: 0,
      percent: 0,
      margin: calculateMeaningfulDifferenceThreshold(dpsError),
    };
  }

  const delta = best.delta;
  const margin = calculateMeaningfulDifferenceThreshold(dpsError, best.dps_error);
  const status = classifyDpsDifference(delta, margin);
  const shared = { delta, margin, percent: baseDps > 0 ? (delta / baseDps) * 100 : 0 };

  if (delta < 0) {
    return {
      ...shared,
      kind: 'keep',
      title: 'No upgrades in these drops',
      detail:
        status === 'within-noise'
          ? `Your current gear holds up. The closest drop is about equal, ${formatDps(delta)} behind.`
          : `Your current gear is better. The closest drop is ${formatDps(delta)} behind.`,
    };
  }

  if (status === 'within-noise') {
    return {
      ...shared,
      kind: 'close',
      title: 'Too close to call',
      detail: `The best drop is only ${formatDps(delta)} ahead, which is inside the margin of error. Your current gear is about as good.`,
    };
  }

  const equals = others.filter(
    (other) =>
      other.delta > 0 &&
      classifyDpsDifference(
        delta - other.delta,
        calculateMeaningfulDifferenceThreshold(best.dps_error ?? dpsError, other.dps_error)
      ) === 'within-noise'
  ).length;
  const certainty =
    status === 'meaningful'
      ? 'This gain is larger than the margin of error.'
      : 'This sim did not report a margin of error, so treat small gains with care.';
  return {
    ...shared,
    kind: 'upgrade',
    title: upgradeTitle(best, itemName),
    detail: equals
      ? `${certainty} ${pluralize(equals, 'other drop is', 'other drops are')} about as good.`
      : certainty,
  };
}

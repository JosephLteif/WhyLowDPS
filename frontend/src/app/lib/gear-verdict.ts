import type { ResultItem, TopGearResult } from './types';
import { calculateMeaningfulDifferenceThreshold, classifyDpsDifference } from './result-insights';
import { pluralize } from './result-summary';

export interface GearVerdict {
  kind: 'change' | 'keep' | 'close' | 'none';
  title: string;
  detail: string;
  /** DPS difference of the best alternative against the equipped gear. */
  delta: number;
  percent: number;
  /** The result the verdict is about, when there is one. */
  result: TopGearResult | null;
}

interface GearVerdictInput {
  results: TopGearResult[];
  baseDps: number;
  dpsError?: number;
  /** `drops` when the compared items are possible loot instead of owned gear. */
  mode?: 'gear' | 'drops';
  /** Looks up a display name for results that only carry an item id. */
  itemName?: (item: ResultItem) => string | undefined;
}

function formatDps(value: number): string {
  return `${Math.round(Math.abs(value)).toLocaleString()} DPS`;
}

function changeTitle(
  result: TopGearResult,
  mode: 'gear' | 'drops',
  itemName: GearVerdictInput['itemName']
): string {
  const changed = result.items.filter((item) => !item.is_kept);
  if (changed.length === 0) return 'Switch to the best setup';
  if (changed.length === 1) {
    const name = itemName?.(changed[0]) || changed[0].name || 'the new item';
    return mode === 'drops' ? `Best drop: ${name}` : `Equip ${name}`;
  }
  return `Change ${pluralize(changed.length, 'item')}`;
}

/** Turns a ranked comparison into the one thing the player should do. */
export function getGearVerdict({
  results,
  baseDps,
  dpsError,
  mode = 'gear',
  itemName,
}: GearVerdictInput): GearVerdict {
  const best = results
    .filter((result) => result.delta !== 0)
    .reduce<TopGearResult | null>(
      (top, result) => (!top || result.delta > top.delta ? result : top),
      null
    );
  if (!best) {
    return {
      kind: 'none',
      title: 'Nothing to compare',
      detail: 'No alternative gave a different result from your current gear.',
      delta: 0,
      percent: 0,
      result: null,
    };
  }

  const delta = best.delta;
  const percent = baseDps > 0 ? (delta / baseDps) * 100 : 0;
  const status = classifyDpsDifference(delta, calculateMeaningfulDifferenceThreshold(dpsError));
  const shared = { delta, percent, result: best };

  if (delta < 0) {
    return {
      ...shared,
      kind: 'keep',
      title: mode === 'drops' ? 'No upgrades in these drops' : 'Keep your current gear',
      detail:
        status === 'within-noise'
          ? `The closest alternative is about equal, ${formatDps(delta)} behind.`
          : `The closest alternative is ${formatDps(delta)} behind.`,
    };
  }

  if (status === 'within-noise') {
    return {
      ...shared,
      kind: 'close',
      title: 'Too close to call',
      detail: `The best alternative is only ${formatDps(delta)} ahead, which is inside the margin of error. Either choice is fine.`,
    };
  }

  return {
    ...shared,
    kind: 'change',
    title: changeTitle(best, mode, itemName),
    detail:
      status === 'meaningful'
        ? 'This gain is larger than the margin of error.'
        : 'This sim did not report a margin of error, so treat small gains with care.',
  };
}

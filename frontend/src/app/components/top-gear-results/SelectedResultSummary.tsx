import { Fragment, type ReactNode } from 'react';
import { useDpsMetric } from '../DpsMetricContext';
import { MeaningfulDifferenceIndicator } from '../ResultInsights';
import ItemNameLink from '../shared/ItemNameLink';
import {
  calculateMeaningfulDifferenceThreshold,
  classifyDpsDifference,
} from '../../lib/result-insights';
import { readUsedTraits } from '../../lib/expansion-traits';
import { pluralize } from '../../lib/result-summary';
import type { TopGearResult } from '../../lib/types';
import type { ItemInfo } from '../../lib/useItemInfo';

interface SelectedResultSummaryProps {
  result: TopGearResult;
  baseDps: number;
  dpsError?: number;
  isTopResult: boolean;
  /** Names and qualities by item id, for results that only carry an id. */
  itemInfo?: Record<number, ItemInfo>;
}

const MAX_NAMED_ITEMS = 2;

/** What to do with the best result, in one line. */
function getAdvice(
  result: TopGearResult,
  margin: number | null,
  itemInfo: SelectedResultSummaryProps['itemInfo']
): ReactNode {
  if (result.delta <= 0) return 'Keep your current gear';
  if (classifyDpsDifference(result.delta, margin) === 'within-noise') {
    return 'Your current gear is about as good';
  }
  const changed = result.items.filter((item) => !item.is_kept && item.item_id > 0);
  const changedTraits = (readUsedTraits(result.expansion_traits)?.choices ?? [])
    .filter((choice) => choice.changed)
    .map((choice) => choice.name);
  if (changed.length === 0 && changedTraits.length > 0) {
    return `Switch to ${changedTraits.join(' and ')}`;
  }
  if (changed.length === 0) return 'Best gear combination';
  if (changed.length > MAX_NAMED_ITEMS) return `Equip these ${pluralize(changed.length, 'item')}`;
  return (
    <>
      Equip{' '}
      {changed.map((item, index) => (
        <Fragment key={`${item.slot}:${item.item_id}`}>
          {index > 0 && ' and '}
          <ItemNameLink item={item} info={itemInfo?.[item.item_id]} />
        </Fragment>
      ))}
    </>
  );
}

/** How the selected gear compares with the equipped gear, and how sure the sim is. */
export default function SelectedResultSummary({
  result,
  baseDps,
  dpsError,
  isTopResult,
  itemInfo,
}: SelectedResultSummaryProps) {
  const { label: dpsLabel, percentDigits } = useDpsMetric();
  const margin = calculateMeaningfulDifferenceThreshold(dpsError, result.dps_error);
  // Colour only a difference that is bigger than chance. Anything else gets a label instead.
  const isClear = classifyDpsDifference(result.delta, margin) === 'meaningful';
  const deltaColor = !isClear
    ? 'text-white'
    : result.delta > 0
      ? 'text-emerald-400'
      : 'text-red-400';
  const sign = result.delta > 0 ? '+' : '';

  return (
    <div className="mt-2 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
        {result.delta === 0 ? (
          <span className="font-semibold text-zinc-200">Current gear</span>
        ) : (
          <>
            <span className={`text-base font-semibold ${deltaColor}`}>
              {sign}
              {Math.round(result.delta).toLocaleString()} {dpsLabel}
              {baseDps > 0 &&
                ` (${sign}${((result.delta / baseDps) * 100).toFixed(percentDigits)}%)`}
            </span>
            {margin != null && (
              <span className="text-zinc-400" title="Smaller differences may just be chance.">
                ± {Math.round(margin).toLocaleString()}
              </span>
            )}
            {!isClear && (
              <MeaningfulDifferenceIndicator
                delta={result.delta}
                dpsError={dpsError}
                resultError={result.dps_error}
              />
            )}
          </>
        )}
      </div>
      {!isTopResult ? (
        <span className="text-xs text-zinc-300">Viewing: {result.name}</span>
      ) : (
        <span className="text-base font-semibold text-white">
          {getAdvice(result, margin, itemInfo)}
        </span>
      )}
    </div>
  );
}

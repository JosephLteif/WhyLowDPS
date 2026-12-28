import { MeaningfulDifferenceIndicator } from '../ResultInsights';
import {
  calculateMeaningfulDifferenceThreshold,
  classifyDpsDifference,
} from '../../lib/result-insights';
import { pluralize } from '../../lib/result-summary';
import type { ResultItem, TopGearResult } from '../../lib/types';

interface SelectedResultSummaryProps {
  result: TopGearResult;
  baseDps: number;
  dpsError?: number;
  isTopResult: boolean;
  /** Looks up a display name for results that only carry an item id. */
  itemName?: (item: ResultItem) => string | undefined;
}

const MAX_NAMED_ITEMS = 2;

/** What to do with the best result, in one line. */
function getAdvice(
  result: TopGearResult,
  margin: number | null,
  itemName: SelectedResultSummaryProps['itemName']
): string {
  if (result.delta <= 0) return 'Keep your current gear';
  if (classifyDpsDifference(result.delta, margin) === 'within-noise') {
    return 'Your current gear is about as good';
  }
  const changed = result.items.filter((item) => !item.is_kept && item.item_id > 0);
  const names = changed.map((item) => itemName?.(item) || item.name).filter(Boolean);
  if (names.length === 0) return 'Best gear combination';
  return names.length <= MAX_NAMED_ITEMS
    ? `Equip ${names.join(' and ')}`
    : `Equip these ${pluralize(names.length, 'item')}`;
}

/** How the selected gear compares with the equipped gear, and how sure the sim is. */
export default function SelectedResultSummary({
  result,
  baseDps,
  dpsError,
  isTopResult,
  itemName,
}: SelectedResultSummaryProps) {
  const margin = calculateMeaningfulDifferenceThreshold(dpsError, result.dps_error);
  const sign = result.delta > 0 ? '+' : '';

  return (
    <div className="mt-1 flex flex-col gap-1 md:items-end">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
        {result.delta === 0 ? (
          <span className="font-semibold text-zinc-200">Current gear</span>
        ) : (
          <>
            <span className="font-semibold text-white">
              {sign}
              {Math.round(result.delta).toLocaleString()} DPS
              {baseDps > 0 && ` (${sign}${((result.delta / baseDps) * 100).toFixed(1)}%)`}
            </span>
            {margin != null && (
              <span className="text-zinc-400" title="Smaller differences may just be chance.">
                ± {Math.round(margin).toLocaleString()}
              </span>
            )}
            <MeaningfulDifferenceIndicator
              delta={result.delta}
              dpsError={dpsError}
              resultError={result.dps_error}
            />
          </>
        )}
      </div>
      {!isTopResult ? (
        <span className="text-xs text-zinc-300">Viewing: {result.name}</span>
      ) : (
        <span className="text-gold text-base font-semibold">
          {getAdvice(result, margin, itemName)}
        </span>
      )}
    </div>
  );
}

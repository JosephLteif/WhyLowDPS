import { MeaningfulDifferenceIndicator } from '../ResultInsights';
import { calculateMeaningfulDifferenceThreshold } from '../../lib/result-insights';
import type { TopGearResult } from '../../lib/types';

interface SelectedResultSummaryProps {
  result: TopGearResult;
  baseDps: number;
  dpsError?: number;
  isTopResult: boolean;
}

/** How the selected gear compares with the equipped gear, and how sure the sim is. */
export default function SelectedResultSummary({
  result,
  baseDps,
  dpsError,
  isTopResult,
}: SelectedResultSummaryProps) {
  const margin = calculateMeaningfulDifferenceThreshold(dpsError, result.dps_error);
  const sign = result.delta > 0 ? '+' : '';

  return (
    <div className="mt-1 flex flex-col gap-1 md:items-end">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
        {result.delta === 0 ? (
          <span className="font-semibold text-zinc-200">Currently equipped</span>
        ) : (
          <>
            <span className="font-semibold text-white">
              {sign}
              {Math.round(result.delta).toLocaleString()} DPS
              {baseDps > 0 && ` (${sign}${((result.delta / baseDps) * 100).toFixed(1)}%)`}
            </span>
            {margin != null && (
              <span className="text-zinc-400" title="Differences smaller than this can be chance.">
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
      ) : result.delta > 0 ? (
        <span className="text-gold/90 text-xs">Best gear combination</span>
      ) : null}
    </div>
  );
}

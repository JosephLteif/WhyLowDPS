import { useDpsMetric } from '../DpsMetricContext';
import { ROW_GRID, ROW_NUMBERS_GRID } from './rowGrid';

export default function RankingsHeader() {
  const { label: dpsLabel } = useDpsMetric();
  return (
    <div className="hidden px-3 pb-2 pt-1.5 xl:block">
      <div className={`${ROW_GRID} border-b border-white/10 pb-3`}>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="w-6 shrink-0 text-center text-xs text-zinc-400">
            #
          </span>
          <span className="text-xs text-zinc-400">
            Items and talents
          </span>
        </div>
        <div className={ROW_NUMBERS_GRID}>
          <span className="text-right text-xs text-zinc-400">
            {dpsLabel} change
          </span>
          <span className="text-right text-xs text-zinc-400">
            {dpsLabel}
          </span>
          <span className="text-right text-xs text-zinc-400">
            Item level
          </span>
          <span className="text-right text-xs text-zinc-400">
            Action
          </span>
        </div>
      </div>
    </div>
  );
}

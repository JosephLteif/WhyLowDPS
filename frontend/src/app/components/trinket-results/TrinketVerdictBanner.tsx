import type { ItemInfo } from '../../lib/useItemInfo';
import type { Trinket, TrinketAnalysis } from '../../lib/trinket-results';
import { getTrinketVerdict, isOtherVersionOfWorn, pairKeeps } from '../../lib/trinket-results';
import { calculateMeaningfulDifferenceThreshold } from '../../lib/result-insights';
import { useDpsMetric } from '../DpsMetricContext';
import ResultBanner, { buildSimStats } from '../ResultBanner';
import TrinketIcon from './TrinketIcon';
import TrinketName from './TrinketName';

export interface TrinketSimFacts {
  playerName?: string;
  playerClass?: string;
  baseDps: number;
  dpsError?: number;
  fightLength?: number;
  desiredTargets?: number;
  iterations?: number;
  elapsedSeconds?: number;
  stageTimings?: Array<{ name: string; elapsed: number }>;
}

/** Opens the results with the answer: which trinkets to use, and what they replace. */
export default function TrinketVerdictBanner({
  analysis,
  itemInfo,
  playerName,
  playerClass,
  baseDps,
  dpsError,
  fightLength,
  desiredTargets,
  iterations,
  elapsedSeconds,
  stageTimings,
}: TrinketSimFacts & { analysis: TrinketAnalysis; itemInfo: Record<number, ItemInfo> }) {
  const { label: dpsLabel, percentDigits } = useDpsMetric();
  const { best, kind, title, detail } = getTrinketVerdict(analysis, dpsLabel);
  const showsGain = best != null && (kind === 'upgrade' || kind === 'close');
  const gain = showsGain ? best.delta : 0;
  const newTrinkets = best ? best.trinkets.filter((trinket) => !trinket.equipped) : [];
  const stays = (worn: Trinket) =>
    kind !== 'upgrade' || !best || pairKeeps(best, worn, analysis.locked);

  const stats = buildSimStats({
    dpsLabel,
    margin: best?.margin ?? calculateMeaningfulDifferenceThreshold(dpsError),
    currentDps: showsGain ? baseDps : undefined,
    fightLength,
    desiredTargets,
    iterations,
    elapsedTime: elapsedSeconds || undefined,
    stageTimings,
  });
  if (!analysis.locked) {
    stats.push({ label: 'Pairs tested', value: analysis.pairs.length.toLocaleString() });
  }

  return (
    <ResultBanner
      name={playerName || 'Trinket results'}
      playerClass={playerClass}
      value={
        showsGain ? `+${Math.round(gain).toLocaleString()}` : Math.round(baseDps).toLocaleString()
      }
      valueClassName={
        kind === 'upgrade' ? 'text-emerald-400' : kind === 'close' ? 'text-amber-300' : undefined
      }
      stats={stats}
    >
      <p className="mt-2 text-sm text-zinc-300 tabular-nums">
        {showsGain
          ? `${baseDps > 0 ? `+${((gain / baseDps) * 100).toFixed(percentDigits)}% ` : ''}for ${Math.round(baseDps + gain).toLocaleString()} ${dpsLabel} in total`
          : 'with your current gear'}
      </p>
      <h1 className="mt-3 text-xl font-semibold tracking-tight text-balance text-white">
        {title}
        {kind === 'upgrade' &&
          newTrinkets.map((trinket, index) => (
            <span key={trinket.key}>
              {index === 0 ? ': ' : ' and '}
              <TrinketName
                trinket={trinket}
                info={itemInfo[trinket.itemId]}
                link
                showLevel={isOtherVersionOfWorn(trinket, analysis.equipped)}
              />
            </span>
          ))}
      </h1>
      <p className="mt-1 max-w-[60ch] text-sm text-zinc-300">{detail}</p>
      {analysis.equipped.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Your trinkets">
          {analysis.equipped.map((trinket, index) => (
            <li key={`${trinket.key}-${index}`} className="flex min-w-0 items-center gap-2">
              <TrinketIcon
                trinket={trinket}
                info={itemInfo[trinket.itemId]}
                className="h-7 w-7 rounded-md"
              />
              <span className="min-w-0 text-zinc-100">
                <span className="text-zinc-400">{stays(trinket) ? 'Keep' : 'Replace'}</span>{' '}
                {itemInfo[trinket.itemId]?.name || trinket.name}
                {newTrinkets.some((other) => isOtherVersionOfWorn(other, [trinket])) &&
                  ` (${trinket.ilevel})`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ResultBanner>
  );
}

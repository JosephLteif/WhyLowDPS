'use client';

import Link from 'next/link';
import { getDropVerdict } from '../../lib/drop-verdict';
import { pluralize } from '../../lib/result-summary';
import { useDpsMetric } from '../DpsMetricContext';
import ResultBanner, { type BannerStat } from '../ResultBanner';
import ItemNameLink from '../shared/ItemNameLink';
import type { TopGearResult } from '../../lib/types';
import type { ItemInfo } from '../../lib/useItemInfo';

interface DropVerdictCardProps {
  playerName: string;
  playerClass: string;
  profileHref?: string | null;
  results: TopGearResult[];
  baseDps: number;
  dpsError?: number;
  fightLength?: number;
  desiredTargets?: number;
  iterations?: number;
  elapsedTime?: number;
  stageTimings?: Array<{ name: string; elapsed: number }>;
  /** Names and qualities by item id, for results that only carry an id. */
  itemInfo?: Record<number, ItemInfo>;
}

function formatClock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  return seconds < 60 ? `${seconds.toFixed(1)}s` : formatClock(seconds);
}

/** Opens a drop sim with the answer: is there an upgrade, or is the gear already good? */
export default function DropVerdictCard({
  playerName,
  playerClass,
  profileHref,
  results,
  baseDps,
  dpsError,
  fightLength,
  desiredTargets,
  iterations,
  elapsedTime,
  stageTimings,
  itemInfo,
}: DropVerdictCardProps) {
  const { label: dpsLabel, percentDigits } = useDpsMetric();
  const verdict = getDropVerdict({ results, baseDps, dpsError, dpsLabel });
  const { margin } = verdict;
  const showsGain = verdict.kind === 'upgrade' || verdict.kind === 'close';
  const stats: BannerStat[] = [];
  if (margin != null) {
    stats.push({
      label: 'Margin of error',
      value: `± ${Math.round(margin).toLocaleString()} ${dpsLabel}`,
      title: 'Smaller differences may just be chance.',
    });
  }
  if (showsGain) {
    stats.push({
      label: 'Current gear',
      value: `${Math.round(baseDps).toLocaleString()} ${dpsLabel}`,
    });
  }
  if (fightLength) stats.push({ label: 'Fight length', value: formatClock(fightLength) });
  if (desiredTargets) {
    stats.push({ label: 'Targets', value: pluralize(desiredTargets, 'boss', 'bosses') });
  }
  if (iterations) stats.push({ label: 'Iterations', value: iterations.toLocaleString() });
  if (elapsedTime != null) {
    stats.push({
      label: 'Sim time',
      value: formatElapsed(elapsedTime),
      title: stageTimings
        ?.map((stage) => `${stage.name}: ${formatElapsed(stage.elapsed)}`)
        .join('\n'),
    });
  }

  return (
    <ResultBanner
      name={
        profileHref ? (
          <Link href={profileHref} className="hover:text-gold transition-colors">
            {playerName}
          </Link>
        ) : (
          playerName
        )
      }
      playerClass={playerClass}
      value={
        showsGain
          ? `+${Math.round(verdict.delta).toLocaleString()}`
          : Math.round(baseDps).toLocaleString()
      }
      valueClassName={
        verdict.kind === 'upgrade'
          ? 'text-emerald-400'
          : verdict.kind === 'close'
            ? 'text-amber-300'
            : undefined
      }
      stats={stats}
    >
      <p className="mt-2 text-sm text-zinc-300 tabular-nums">
        {showsGain ? (
          <>
            <span>+{verdict.percent.toFixed(percentDigits)}%</span>{' '}
            <span>
              for {Math.round(baseDps + verdict.delta).toLocaleString()} {dpsLabel} in total
            </span>
          </>
        ) : (
          'with your current gear'
        )}
      </p>
      <h1 className="mt-3 text-xl font-semibold tracking-tight text-balance text-white">
        {verdict.title}
        {verdict.item && (
          <>
            : <ItemNameLink item={verdict.item} info={itemInfo?.[verdict.item.item_id]} />
          </>
        )}
      </h1>
      <p className="mt-1 max-w-[60ch] text-sm text-zinc-300">{verdict.detail}</p>
    </ResultBanner>
  );
}

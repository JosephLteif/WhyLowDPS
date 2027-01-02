'use client';

import Link from 'next/link';
import { getDropVerdict } from '../../lib/drop-verdict';
import { useDpsMetric } from '../DpsMetricContext';
import ResultBanner, { buildSimStats } from '../ResultBanner';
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
  const stats = buildSimStats({
    dpsLabel,
    margin,
    currentDps: showsGain ? baseDps : undefined,
    fightLength,
    desiredTargets,
    iterations,
    elapsedTime,
    stageTimings,
  });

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

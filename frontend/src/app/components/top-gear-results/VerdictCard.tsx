'use client';

import Link from 'next/link';
import { getGearVerdict } from '../../lib/gear-verdict';
import { calculateMeaningfulDifferenceThreshold } from '../../lib/result-insights';
import { pluralize } from '../../lib/result-summary';
import type { ResultItem, TopGearResult } from '../../lib/types';

interface VerdictCardProps {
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
  mode?: 'gear' | 'drops';
  itemName?: (item: ResultItem) => string | undefined;
}

function formatClock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  return seconds < 60 ? `${seconds.toFixed(1)}s` : formatClock(seconds);
}

export default function VerdictCard({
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
  mode = 'gear',
  itemName,
}: VerdictCardProps) {
  const verdict = getGearVerdict({ results, baseDps, dpsError, mode, itemName });
  const margin = calculateMeaningfulDifferenceThreshold(dpsError);
  const showsGain = verdict.kind === 'change' || verdict.kind === 'close';
  const details: Array<[label: string, value: string, title?: string]> = [];
  if (margin != null) {
    details.push([
      'Margin of error',
      `± ${Math.round(margin).toLocaleString()} DPS`,
      'Differences smaller than this can be chance.',
    ]);
  }
  if (showsGain) details.push(['Current gear', `${Math.round(baseDps).toLocaleString()} DPS`]);
  if (fightLength) details.push(['Fight length', formatClock(fightLength)]);
  if (desiredTargets) details.push(['Targets', pluralize(desiredTargets, 'boss', 'bosses')]);
  if (iterations) details.push(['Iterations', iterations.toLocaleString()]);
  if (elapsedTime != null) {
    details.push([
      'Sim time',
      formatElapsed(elapsedTime),
      stageTimings?.map((stage) => `${stage.name}: ${formatElapsed(stage.elapsed)}`).join('\n'),
    ]);
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-zinc-300">
            {profileHref ? (
              <Link href={profileHref} className="hover:text-gold font-semibold text-zinc-100">
                {playerName}
              </Link>
            ) : (
              <span className="font-semibold text-zinc-100">{playerName}</span>
            )}{' '}
            {playerClass}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance text-white sm:text-3xl">
            {verdict.title}
          </h1>
          <p className="mt-2 max-w-[60ch] text-sm text-zinc-300">{verdict.detail}</p>
        </div>
        <div className="shrink-0 tabular-nums md:text-right">
          {showsGain ? (
            <>
              <p
                className={`text-3xl font-semibold sm:text-4xl ${
                  verdict.kind === 'change' ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                +{Math.round(verdict.delta).toLocaleString()} DPS
              </p>
              <p className="mt-1 text-sm text-zinc-300">
                <span>+{verdict.percent.toFixed(1)}%</span>{' '}
                <span>for {Math.round(baseDps + verdict.delta).toLocaleString()} DPS in total</span>
              </p>
            </>
          ) : (
            <>
              <p className="text-3xl font-semibold text-white sm:text-4xl">
                {Math.round(baseDps).toLocaleString()} DPS
              </p>
              <p className="mt-1 text-sm text-zinc-300">with your current gear</p>
            </>
          )}
        </div>
      </div>
      {details.length > 0 && (
        <dl className="border-border mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t pt-4 text-sm">
          {details.map(([label, value, title]) => (
            <div key={label} title={title || undefined}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd className="font-medium text-zinc-100 tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

'use client';

import { useMemo, useState } from 'react';
import type { TopGearResult } from '../lib/types';
import type { Instance } from '../drop-finder/types';
import {
  buildDropSourcePriorities,
  isTrashSource,
  sortDropSources,
  type DropSourceContext,
  type DropSourcePriority as DropSource,
  type DropSourceSort,
} from '../lib/drop-source-priority';
import { pluralize } from '../lib/result-summary';

interface DropSourcePriorityProps {
  results: TopGearResult[];
  sourceInstances?: Instance[];
  dpsError?: number;
  context?: DropSourceContext;
  selectedSourceKey?: string | null;
  onSelectSource: (sourceKey: string | null) => void;
}

const SORT_OPTIONS: [DropSourceSort, string][] = [
  ['expected', 'Expected gain'],
  ['best', 'Best drop'],
  ['chance', 'Upgrade chance'],
];

// No unit here: the gain is group DPS for some sims.
function formatGain(value: number): string {
  if (value <= 0) return '0';
  return value < 1 ? '+<1' : `+${Math.round(value).toLocaleString()}`;
}

function chanceText(source: DropSource): string {
  return `${source.upgradeCount} in ${source.itemCount} chance of an upgrade`;
}

/** The answer in one line. Follows the default order, whatever the cards are sorted by. */
function getAdvice(ranked: DropSource[]): string {
  const [first] = ranked;
  if (!ranked.some((source) => source.upgradeCount > 0)) {
    return 'No source stands out: none of these drops is a clear upgrade.';
  }
  if (first.upgradeCount === 0) return 'Only trash drops hold an upgrade.';
  if (first.expectedGain == null) {
    return `Start with ${first.name}: its best item gains ${formatGain(first.bestDelta)}.`;
  }
  return `Go to ${first.name} first: ${formatGain(first.expectedGain)} on average, ${chanceText(first)}.`;
}

/** Why the best drop in the headline can come from another source than the first one here. */
function getBestDropNote(ranked: DropSource[]): string | null {
  const [first] = ranked;
  const best = ranked.reduce((top, source) => (source.bestDelta > top.bestDelta ? source : top));
  if (first.expectedGain == null || first.upgradeCount === 0) return null;
  if (best.bestDelta <= first.bestDelta) return null;
  return best.expectedGain == null
    ? `The best drop above is from ${best.name}, which has no average to compare.`
    : `The best drop above is from ${best.name}. This ranks by the average drop, not the single best one.`;
}

export default function DropSourcePriority({
  results,
  sourceInstances = [],
  dpsError,
  context,
  selectedSourceKey = null,
  onSelectSource,
}: DropSourcePriorityProps) {
  const [sort, setSort] = useState<DropSourceSort>('expected');
  const ranked = useMemo(
    () => buildDropSourcePriorities(results, sourceInstances, dpsError, context),
    [results, sourceInstances, dpsError, context]
  );
  const priorities = useMemo(() => sortDropSources(ranked, sort), [ranked, sort]);
  const selectedPriority = priorities.find((priority) => priority.key === selectedSourceKey);

  if (priorities.length === 0) return null;

  const bestDropNote = getBestDropNote(ranked);
  const hasRandom = ranked.some((source) => source.expectedGain != null);

  return (
    <section
      data-tour="drop-finder-priority"
      aria-labelledby="drop-source-priority-title"
      className="border-border mb-5 border-b pb-5"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="drop-source-priority-title" className="section-title">
            Where to go first
          </h3>
          <p className="mt-1 text-sm text-zinc-200">{getAdvice(ranked)}</p>
          {bestDropNote ? <p className="mt-1 text-xs text-zinc-400">{bestDropNote}</p> : null}
        </div>
        {hasRandom && priorities.length > 1 ? (
          <div
            role="group"
            aria-label="Sort sources by"
            className="flex flex-wrap items-center gap-1"
          >
            {SORT_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={sort === value}
                onClick={() => setSort(value)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  sort === value
                    ? 'border-gold/40 bg-gold/[0.08] text-gold'
                    : 'border-border bg-surface-2 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {selectedPriority ? (
        <div className="border-gold/30 bg-gold/[0.08] mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
          <p className="text-zinc-300">
            Showing <span className="text-gold font-semibold">{selectedPriority.name}</span> only
          </p>
          <button
            type="button"
            onClick={() => onSelectSource(null)}
            className="btn-sm focus-visible:ring-gold/60 focus-visible:ring-2 focus-visible:outline-none"
          >
            Show all sources
          </button>
        </div>
      ) : null}

      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {priorities.map((priority, index) => {
          const isSelected = priority.key === selectedSourceKey;
          const kindLabel = isTrashSource(priority.name) ? 'Not from a boss' : priority.kindLabel;
          const isRandom = priority.expectedGain != null;
          const gain = priority.expectedGain ?? priority.bestDelta;
          return (
            <button
              key={priority.key}
              type="button"
              aria-label={`Show only ${priority.name} ${kindLabel.toLowerCase()} items`}
              aria-describedby={`drop-source-${index}`}
              aria-pressed={isSelected}
              title={`Show only ${priority.name} items`}
              onClick={() => onSelectSource(isSelected ? null : priority.key)}
              className={`hover:border-gold/60 focus-visible:ring-gold/60 w-full min-w-0 rounded-lg border p-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                isSelected
                  ? 'border-gold/60 bg-gold/[0.12] ring-gold/30 ring-1'
                  : 'border-border/70 bg-surface-2/70'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isSelected ? 'bg-gold text-black' : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-100" title={priority.name}>
                    {priority.name}
                  </p>
                  <p className="text-2xs mt-0.5 text-zinc-400">{kindLabel}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`text-lg leading-none font-bold tabular-nums ${
                      priority.upgradeCount > 0 ? 'text-emerald-300' : 'text-zinc-300'
                    }`}
                  >
                    {formatGain(gain)}
                  </p>
                  <p className="text-2xs mt-1 text-zinc-400">
                    {isRandom ? 'on average' : 'best item'}
                  </p>
                </div>
              </div>

              <div id={`drop-source-${index}`} className="mt-2 space-y-1 text-xs text-zinc-400">
                <p className={priority.upgradeCount > 0 ? 'text-zinc-200' : undefined}>
                  {isRandom
                    ? chanceText(priority)
                    : priority.mode === 'chosen'
                      ? 'You choose the item'
                      : pluralize(priority.upgradeCount, 'likely upgrade')}
                </p>
                <p className="truncate" title={priority.bestItemName || undefined}>
                  {priority.bestDelta > 0
                    ? `Best: ${formatGain(priority.bestDelta)}${
                        priority.bestItemName ? `, ${priority.bestItemName}` : ''
                      }`
                    : 'No item gains anything'}
                </p>
                {isRandom && priority.notSimmedCount > 0 ? (
                  <p>{priority.notSimmedCount} not simmed, counted as no gain</p>
                ) : null}
                {isRandom && !priority.poolKnown ? <p>Based on simmed items only</p> : null}
              </div>
            </button>
          );
        })}
      </div>

      {hasRandom ? (
        <details className="mt-3 text-xs text-zinc-400">
          <summary className="cursor-pointer text-zinc-300">How the average is worked out</summary>
          <p className="mt-1 max-w-[70ch] leading-5">
            It is what one item from that source gains you on average, if every item is equally
            likely to drop. Items that are worse, inside the margin of error or not simmed count as
            no gain. Each item counts once, with its best result. That can include a Catalyst change
            or upgrades you still have to pay for. Pick one spec to match your loot spec.
          </p>
        </details>
      ) : null}
    </section>
  );
}

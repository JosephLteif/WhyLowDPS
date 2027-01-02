'use client';

import { Search } from 'lucide-react';
import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { isRaidSource, type SourceNavigationItem } from '../../lib/source-navigation';
import { pluralize } from '../../lib/result-summary';
import type { TrinketSources } from '../../lib/useTrinketSources';
import {
  formatSignedNumber,
  getTrinketVerdict,
  isOtherVersionOfWorn,
  type TrinketAnalysis,
  trinketOutcome,
  type TrinketPair,
  type TrinketRow,
} from '../../lib/trinket-results';
import type { ItemInfo } from '../../lib/useItemInfo';
import { useDpsMetric } from '../DpsMetricContext';
import DpsChangeBar, { type BarScale, buildBarScale, OUTCOME_TEXT } from './DpsChangeBar';
import TrinketIcon from './TrinketIcon';
import TrinketName from './TrinketName';
import TrinketPanel from './TrinketPanel';

const ROWS_SHOWN = 8;
// Tailwind `lg`, where the panel fits next to the list.
const WIDE_QUERY = '(min-width: 1024px)';

type SourceFilter = 'all' | 'raid' | 'dungeon';
const SOURCE_FILTERS: Array<[SourceFilter, string]> = [
  ['all', 'All'],
  ['raid', 'Raids'],
  ['dungeon', 'Dungeons'],
];

function useIsWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia?.(WIDE_QUERY);
      media?.addEventListener('change', onChange);
      return () => media?.removeEventListener('change', onChange);
    },
    () => window.matchMedia?.(WIDE_QUERY).matches ?? true,
    () => true
  );
}

function sourceKind(source: SourceNavigationItem | undefined): SourceFilter | null {
  if (!source) return null;
  if (isRaidSource(source)) return 'raid';
  return /dungeon/i.test(source.source_type || '') ? 'dungeon' : null;
}

interface TrinketRankingProps {
  analysis: TrinketAnalysis;
  baseDps: number;
  itemInfo: Record<number, ItemInfo>;
  sourceData: TrinketSources;
  isPairSaved: (pair: TrinketPair) => boolean;
  onToggleWishlist: (pair: TrinketPair) => void;
  wishlistMessage: (pair: TrinketPair) => ReactNode;
}

/** Every trinket at the DPS of its best pair, with the details of the chosen one next to it. */
export default function TrinketRanking({
  analysis,
  baseDps,
  itemInfo,
  sourceData,
  isPairSaved,
  onToggleWishlist,
  wishlistMessage,
}: TrinketRankingProps) {
  const { label: dpsLabel } = useDpsMetric();
  const isWide = useIsWide();
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [showAll, setShowAll] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const { sources, instances } = sourceData;

  const kinds = new Set(analysis.rows.map((row) => sourceKind(sources[row.trinket.itemId])));
  const canFilterBySource = kinds.has('raid') && kinds.has('dungeon');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = analysis.rows.filter((row) => {
    const source = sources[row.trinket.itemId];
    if (canFilterBySource && sourceFilter !== 'all' && sourceKind(source) !== sourceFilter) {
      return false;
    }
    const name = (itemInfo[row.trinket.itemId]?.name || row.trinket.name).toLowerCase();
    return terms.every((term) => name.includes(term));
  });
  const visible = showAll ? matches : matches.slice(0, ROWS_SHOWN);
  const hiddenCount = matches.length - visible.length;
  const scale = buildBarScale(visible.map((row) => row.partners[0].pair.delta));
  const chosen = visible.find((row) => row.trinket.key === selectedKey);
  // Next to the list there is room for details from the start. Below a row they would push it away.
  // They start on the pair the banner names, which is not always the one with the highest DPS.
  const { best } = getTrinketVerdict(analysis);
  const named = visible.find((row) =>
    best?.trinkets.some((trinket) => !trinket.equipped && trinket.key === row.trinket.key)
  );
  const selected = chosen || (isWide ? named || visible[0] : undefined);
  const evenPair = visible
    .map((row) => row.partners[0].pair)
    .find((pair) => !pair.isCurrent && trinketOutcome(pair) === 'even');

  const panel = selected && (
    <TrinketPanel
      key={selected.trinket.key}
      row={selected}
      startPair={chosen ? undefined : best}
      analysis={analysis}
      itemInfo={itemInfo}
      sources={sources}
      instances={instances}
      isPairSaved={isPairSaved}
      onToggleWishlist={onToggleWishlist}
      wishlistMessage={wishlistMessage}
    />
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section aria-label="Trinkets" className="card @container min-w-0">
        <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="section-title">Trinkets</h2>
            {!analysis.locked && (
              <p className="text-xs text-zinc-400">
                {dpsLabel} shown is for each trinket&apos;s best pair.
              </p>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 @2xl:w-auto">
            {canFilterBySource && (
              <div
                role="group"
                aria-label="Where trinkets drop"
                className="border-border bg-surface-2 flex rounded-lg border p-0.5"
              >
                {SOURCE_FILTERS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={sourceFilter === key}
                    onClick={() => setSourceFilter(key)}
                    className={`focus-visible:ring-gold/60 min-h-9 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none sm:min-h-7 ${
                      sourceFilter === key
                        ? 'bg-gold/15 text-gold-light'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="relative min-w-40 flex-1 @2xl:w-44 @2xl:flex-none">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search trinkets"
                placeholder="Search trinkets"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="field-sm w-full pl-8"
              />
            </div>
          </div>
        </div>

        <p aria-live="polite" className="sr-only">
          {query.trim() && pluralize(matches.length, 'trinket found', 'trinkets found')}
        </p>
        {visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-400">
            {query.trim()
              ? `No trinkets match "${query.trim()}".`
              : 'No trinkets from this source in this sim.'}
          </p>
        ) : (
          <ol className="space-y-0.5 p-2">
            {visible.map((row) => {
              const isSelected = row.trinket.key === selected?.trinket.key;
              return (
                <li key={row.trinket.key}>
                  <RankingRow
                    row={row}
                    info={itemInfo[row.trinket.itemId]}
                    showLevel={isOtherVersionOfWorn(row.trinket, analysis.equipped)}
                    source={sources[row.trinket.itemId]}
                    baseDps={baseDps}
                    scale={scale}
                    isSelected={isSelected}
                    isWide={isWide}
                    onSelect={() => setSelectedKey(isSelected && !isWide ? null : row.trinket.key)}
                  />
                  {!isWide && isSelected && <div className="px-2 pt-4 pb-5">{panel}</div>}
                </li>
              );
            })}
          </ol>
        )}

        {(hiddenCount > 0 || (showAll && matches.length > ROWS_SHOWN)) && (
          <div className="px-4 pb-4 sm:px-5">
            <button
              type="button"
              className="btn-sm w-full py-2.5"
              aria-expanded={showAll}
              onClick={() => setShowAll((value) => !value)}
            >
              {hiddenCount > 0
                ? `Show ${hiddenCount} more ${hiddenCount === 1 ? 'trinket' : 'trinkets'}`
                : 'Show fewer trinkets'}
            </button>
          </div>
        )}
        {evenPair && (
          <p className="px-4 pb-4 text-xs text-zinc-400 sm:px-5">
            {evenPair.margin == null
              ? 'Grey means about as good as what you wear.'
              : `Grey means inside the margin of error of ± ${Math.round(evenPair.margin).toLocaleString()} ${dpsLabel}, so about as good as what you wear.`}
          </p>
        )}
      </section>

      {isWide && panel && (
        <aside aria-label="Trinket details" className="card min-w-0 p-5">
          {panel}
        </aside>
      )}
    </div>
  );
}

function RankingRow({
  row,
  info,
  showLevel,
  source,
  baseDps,
  scale,
  isSelected,
  isWide,
  onSelect,
}: {
  row: TrinketRow;
  info?: ItemInfo;
  showLevel: boolean;
  source?: SourceNavigationItem;
  baseDps: number;
  scale: BarScale;
  isSelected: boolean;
  isWide: boolean;
  onSelect: () => void;
}) {
  const { percentDigits } = useDpsMetric();
  const { pair } = row.partners[0];
  const outcome = trinketOutcome(pair);
  const place = [source?.encounter, source?.instance_name].filter(Boolean).join(', ');
  const percent = baseDps > 0 ? Math.abs((pair.delta / baseDps) * 100).toFixed(percentDigits) : '';
  const sign = pair.delta < 0 ? '−' : '+';

  return (
    <button
      type="button"
      aria-pressed={isWide ? isSelected : undefined}
      aria-expanded={isWide ? undefined : isSelected}
      onClick={onSelect}
      className={`focus-visible:ring-gold/60 grid w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-2 py-2.5 text-left ring-inset focus-visible:ring-2 focus-visible:outline-none @lg:grid-cols-[1.25rem_3rem_minmax(0,1fr)_7rem_5.5rem] @2xl:grid-cols-[1.25rem_3rem_minmax(0,1fr)_12rem_7rem] @2xl:px-3 ${
        isSelected ? 'bg-gold/[0.06] ring-gold/40 ring-1' : 'hover:bg-white/[0.03]'
      }`}
    >
      <span className="hidden text-center text-sm text-zinc-400 tabular-nums @lg:block">
        {row.rank}
      </span>
      <TrinketIcon
        trinket={row.trinket}
        info={info}
        className="h-10 w-10 rounded-lg @lg:h-12 @lg:w-12"
      />
      <span className="min-w-0">
        <span className="block text-[0.9375rem] leading-snug font-semibold">
          <TrinketName trinket={row.trinket} info={info} showLevel={showLevel} />
        </span>
        {(row.trinket.equipped || place) && (
          <span className="mt-1 flex">
            {row.trinket.equipped ? (
              <span className="rounded border border-sky-400/45 bg-sky-500/10 px-1.5 py-0.5 text-xs font-medium text-sky-200">
                Equipped
              </span>
            ) : (
              <span className="truncate rounded border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-200">
                {place}
              </span>
            )}
          </span>
        )}
      </span>
      <span className="order-last col-span-full @lg:order-none @lg:col-span-1">
        <DpsChangeBar
          delta={pair.delta}
          scale={scale}
          outcome={outcome}
          className="h-2 @lg:h-3.5"
        />
      </span>
      <span
        className={`text-right font-semibold whitespace-nowrap tabular-nums ${OUTCOME_TEXT[outcome]}`}
      >
        {formatSignedNumber(pair.delta)}
        {outcome === 'even' && <span className="sr-only"> (about equal)</span>}
        {percent && (
          <span className="block text-xs font-normal @2xl:ml-1.5 @2xl:inline">
            {sign}
            {percent}%
          </span>
        )}
      </span>
    </button>
  );
}

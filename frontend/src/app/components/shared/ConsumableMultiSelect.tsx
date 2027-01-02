'use client';

import { useId, useState } from 'react';
import type { OptionEntry } from '../../lib/sim-options-catalog';
import { useItemIcons } from '../../lib/useWowheadIcons';
import WowheadHover from './WowheadHover';
import { optionQualityFamily, optionSelectLabel, remapQuality } from './ConsumableSelect';

const QUALITIES = [
  { rank: 3, name: 'Gold', on: 'border-amber-300/50 bg-amber-500/20 text-amber-300' },
  { rank: 2, name: 'Silver', on: 'border-zinc-300/50 bg-zinc-400/20 text-zinc-100' },
  { rank: 1, name: 'Bronze', on: 'border-orange-400/50 bg-orange-600/20 text-orange-300' },
];
const BEST_QUALITY = 3;
const EVERY_QUALITY = 0;
/** Longer lists start with the first few items and a button for the rest. */
const LONG_LIST = 9;
const SHORT_LIST = 6;

interface ConsumableGroup {
  key: string;
  title: string;
  options: OptionEntry[];
  selected: string[];
  onChange: (next: string[]) => void;
}

interface Item {
  family: string;
  label: string;
  icon: string;
  itemId?: number;
  /** Best quality first. Items without qualities have one entry. */
  versions: { token: string; rank?: number }[];
}

function toItems(options: OptionEntry[]): Item[] {
  const families = new Map<string, OptionEntry[]>();
  for (const option of options) {
    const family = optionQualityFamily(option);
    families.set(family, [...(families.get(family) ?? []), option]);
  }
  return [...families].map(([family, entries]) => {
    const highest = Math.max(...entries.map((entry) => entry.craftingQuality || 0));
    const versions = new Map<string, number | undefined>();
    for (const entry of entries) {
      versions.set(entry.token || entry.key, remapQuality(entry.craftingQuality, highest));
    }
    return {
      family,
      label: optionSelectLabel(entries[0]),
      icon: entries[0].icon,
      itemId: entries[0].itemId,
      versions: [...versions]
        .map(([token, rank]) => ({ token, rank }))
        .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0)),
    };
  });
}

const isChosen = (item: Item, selected: string[]) =>
  item.versions.some((version) => selected.includes(version.token));

const tokensAt = (item: Item, quality: number) =>
  item.versions
    .filter((version) => quality === EVERY_QUALITY || version.rank === quality)
    .map((version) => version.token);

/** An item that lacks the quality is chosen at its best one. */
const tokensToChoose = (item: Item, quality: number) => {
  const tokens = tokensAt(item, quality);
  return tokens.length > 0 ? tokens : [item.versions[0].token];
};

function GroupSection({
  group,
  items,
  quality,
}: {
  group: ConsumableGroup;
  items: Item[];
  quality: number;
}) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  // An item that was just unticked stays in place instead of vanishing under the pointer.
  const [touched, setTouched] = useState<string[]>([]);
  const icons = useItemIcons(items.flatMap((item) => (item.itemId ? [item.itemId] : [])));
  const { selected, onChange } = group;

  const shown =
    expanded || items.length <= LONG_LIST
      ? items
      : items.filter(
          (item, index) =>
            index < SHORT_LIST || touched.includes(item.family) || isChosen(item, selected)
        );
  const allChosen = items.length > 0 && items.every((item) => isChosen(item, selected));

  const toggleItem = (item: Item) => {
    const tokens = item.versions.map((version) => version.token);
    setTouched((prev) => (prev.includes(item.family) ? prev : [...prev, item.family]));
    onChange(
      isChosen(item, selected)
        ? selected.filter((token) => !tokens.includes(token))
        : [...selected, ...tokensToChoose(item, quality)]
    );
  };
  const toggleToken = (token: string) =>
    onChange(
      selected.includes(token) ? selected.filter((entry) => entry !== token) : [...selected, token]
    );
  const selectAll = () =>
    onChange([
      ...selected,
      ...items
        .filter((item) => !isChosen(item, selected))
        .flatMap((item) => tokensToChoose(item, quality)),
    ]);

  return (
    <div role="group" aria-labelledby={titleId} className="border-border/70 border-t py-3">
      <div className="flex min-h-8 items-center gap-2">
        <span id={titleId} className="text-sm font-medium text-zinc-100">
          {group.title}
        </span>
        <span className="text-xs text-zinc-400">
          {selected.length > 0 ? `${selected.length} to compare` : 'None'}
        </span>
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => (allChosen ? onChange([]) : selectAll())}
            aria-label={`${allChosen ? 'Clear' : 'Select all'}: ${group.title}`}
            className="ml-auto rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            {allChosen ? 'Clear' : 'Select all'}
          </button>
        )}
      </div>
      {/* Wide enough for the longest name next to its quality buttons, so choosing moves nothing. */}
      <div className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-1.5">
        {shown.map((item) => {
          const chosen = isChosen(item, selected);
          return (
            <div
              key={item.family}
              className={`flex min-h-10 min-w-0 items-center gap-1 rounded-lg border pr-1.5 transition-colors ${
                chosen
                  ? 'border-gold/40 bg-gold/[0.08]'
                  : 'border-border bg-surface-2 hover:border-zinc-500'
              }`}
            >
              <button
                type="button"
                aria-pressed={chosen}
                onClick={() => toggleItem(item)}
                className={`focus-visible:ring-gold/60 flex min-h-10 min-w-0 flex-1 items-center rounded-lg px-2.5 text-left text-sm font-medium focus-visible:ring-2 focus-visible:outline-none ${
                  chosen ? 'text-gold' : 'text-zinc-200 hover:text-white'
                }`}
              >
                <WowheadHover
                  id={item.itemId}
                  className="flex min-h-10 min-w-0 flex-1 items-center gap-2"
                >
                  <img
                    src={`https://wow.zamimg.com/images/wow/icons/large/${
                      (item.itemId && icons.get(item.itemId)) || item.icon
                    }.jpg`}
                    alt=""
                    className="h-[22px] w-[22px] shrink-0 rounded-[4px]"
                  />
                  <span className="min-w-0 break-words">{item.label}</span>
                </WowheadHover>
              </button>
              {chosen &&
                item.versions.length > 1 &&
                item.versions.map(({ token, rank }) => {
                  const style = QUALITIES.find((entry) => entry.rank === rank);
                  if (!style) return null;
                  const on = selected.includes(token);
                  return (
                    <button
                      key={token}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${style.name}: ${item.label}`}
                      onClick={() => toggleToken(token)}
                      className={`focus-visible:ring-gold/60 min-h-7 shrink-0 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                        on
                          ? style.on
                          : 'border-transparent text-zinc-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {style.name}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </div>
      {items.length > LONG_LIST && (expanded || shown.length < items.length) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="mt-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
        >
          {expanded ? 'Show fewer' : `Show ${items.length - shown.length} more`}
        </button>
      )}
    </div>
  );
}

function readQuality(storageKey?: string): number {
  if (!storageKey) return EVERY_QUALITY;
  try {
    const stored = localStorage.getItem(storageKey);
    const rank = stored === null ? BEST_QUALITY : Number(stored);
    return [EVERY_QUALITY, 1, 2, 3].includes(rank) ? rank : BEST_QUALITY;
  } catch {
    return BEST_QUALITY;
  }
}

/** Picks several consumables to compare. A chosen item starts at the quality set at the top. */
export default function ConsumableMultiSelect({
  groups,
  total,
  qualityStorageKey,
}: {
  groups: ConsumableGroup[];
  /** Says how much the run compares. */
  total: string;
  /** Remembers the quality, starting at gold. Without it, every quality is compared at first. */
  qualityStorageKey?: string;
}) {
  const [quality, setQuality] = useState(() => readQuality(qualityStorageKey));
  const parsed = groups.map((group) => ({ group, items: toItems(group.options) }));
  const ranks = QUALITIES.filter(({ rank }) =>
    parsed.some(({ items }) =>
      items.some((item) => item.versions.length > 1 && item.versions.some((v) => v.rank === rank))
    )
  );
  const anyChosen = groups.some((group) => group.selected.length > 0);

  /** Also changes what is chosen already. An item that lacks the quality stays as it is. */
  const changeQuality = (next: number) => {
    setQuality(next);
    try {
      if (qualityStorageKey) localStorage.setItem(qualityStorageKey, String(next));
    } catch {}
    for (const { group, items } of parsed) {
      let selected = group.selected;
      for (const item of items) {
        if (item.versions.length < 2 || !isChosen(item, selected)) continue;
        const wanted = tokensAt(item, next);
        if (wanted.length === 0) continue;
        const tokens = item.versions.map((version) => version.token);
        selected = [...selected.filter((token) => !tokens.includes(token)), ...wanted];
      }
      if (selected !== group.selected) group.onChange(selected);
    }
  };

  const choices = [
    ...ranks,
    { rank: EVERY_QUALITY, name: ranks.length > 2 ? 'Every quality' : 'Both' },
  ];

  return (
    <div>
      {/* Always the same size, so choosing an item never moves the list. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3">
        <p aria-live="polite" className="min-w-0 basis-full text-sm text-zinc-300 md:flex-1">
          {total}
        </p>
        {ranks.length > 1 && (
          <div
            role="group"
            aria-label="Quality for everything you choose"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span aria-hidden className="mr-1 text-xs text-zinc-300">
              Quality
            </span>
            {choices.map(({ rank, name }) => (
              <button
                key={rank}
                type="button"
                aria-pressed={quality === rank}
                onClick={() => changeQuality(rank)}
                className={`focus-visible:ring-gold/60 min-h-8 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                  quality === rank
                    ? 'border-gold/40 bg-gold/[0.08] text-gold'
                    : 'border-border bg-surface-2 text-zinc-200 hover:border-zinc-500 hover:text-white'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          disabled={!anyChosen}
          onClick={() => groups.forEach((group) => group.onChange([]))}
          className="ml-auto rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors enabled:hover:bg-white/5 enabled:hover:text-white disabled:opacity-40 md:ml-0"
        >
          Clear all
        </button>
      </div>
      {parsed.map(({ group, items }) => (
        <GroupSection key={group.key} group={group} items={items} quality={quality} />
      ))}
    </div>
  );
}

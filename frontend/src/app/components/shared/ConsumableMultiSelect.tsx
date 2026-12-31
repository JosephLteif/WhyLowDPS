'use client';

import { useId, useState } from 'react';
import type { OptionEntry } from '../../lib/sim-options-catalog';
import { useItemIcons } from '../../lib/useWowheadIcons';
import { optionQualityFamily, optionSelectLabel, remapQuality } from './ConsumableSelect';

const QUALITIES = [
  { rank: 3, name: 'Gold', on: 'border-amber-300/50 bg-amber-500/20 text-amber-300' },
  { rank: 2, name: 'Silver', on: 'border-zinc-300/50 bg-zinc-400/20 text-zinc-100' },
  { rank: 1, name: 'Bronze', on: 'border-orange-400/50 bg-orange-600/20 text-orange-300' },
];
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

function GroupSection({ group, items }: { group: ConsumableGroup; items: Item[] }) {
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
        : [...selected, tokens[0]]
    );
  };
  const toggleToken = (token: string) =>
    onChange(
      selected.includes(token) ? selected.filter((entry) => entry !== token) : [...selected, token]
    );
  const selectAll = () =>
    onChange([
      ...selected,
      ...items.filter((item) => !isChosen(item, selected)).map((item) => item.versions[0].token),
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
                data-wowhead={item.itemId ? `item=${item.itemId}` : undefined}
                className={`focus-visible:ring-gold/60 flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium focus-visible:ring-2 focus-visible:outline-none ${
                  chosen ? 'text-gold' : 'text-zinc-200 hover:text-white'
                }`}
              >
                <img
                  src={`https://wow.zamimg.com/images/wow/icons/large/${
                    (item.itemId && icons.get(item.itemId)) || item.icon
                  }.jpg`}
                  alt=""
                  className="h-[22px] w-[22px] shrink-0 rounded-[4px]"
                />
                <span className="min-w-0 break-words">{item.label}</span>
              </button>
              {chosen &&
                item.versions.length > 1 &&
                item.versions.map(({ token, rank }) => {
                  const quality = QUALITIES.find((entry) => entry.rank === rank);
                  if (!quality) return null;
                  const on = selected.includes(token);
                  return (
                    <button
                      key={token}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${quality.name}: ${item.label}`}
                      onClick={() => toggleToken(token)}
                      className={`focus-visible:ring-gold/60 min-h-7 shrink-0 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                        on
                          ? quality.on
                          : 'border-transparent text-zinc-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {quality.name}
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

/** Picks several consumables to compare. A chosen item starts at its best quality. */
export default function ConsumableMultiSelect({
  groups,
  total,
}: {
  groups: ConsumableGroup[];
  /** Says how much the run compares. */
  total: string;
}) {
  const parsed = groups.map((group) => ({ group, items: toItems(group.options) }));
  const withQuality = parsed.map(({ group, items }) => ({
    group,
    chosen: items.filter((item) => item.versions.length > 1 && isChosen(item, group.selected)),
  }));
  const ranks = QUALITIES.filter(({ rank }) =>
    withQuality.some(({ chosen }) =>
      chosen.some((item) => item.versions.some((version) => version.rank === rank))
    )
  );
  const anyChosen = groups.some((group) => group.selected.length > 0);

  /** Without a rank, every quality is chosen. An item that lacks the rank stays as it is. */
  const setQuality = (rank?: number) => {
    for (const { group, chosen } of withQuality) {
      let next = group.selected;
      for (const item of chosen) {
        const wanted = item.versions.filter((v) => rank === undefined || v.rank === rank);
        if (wanted.length === 0) continue;
        const tokens = item.versions.map((version) => version.token);
        next = [
          ...next.filter((token) => !tokens.includes(token)),
          ...wanted.map((version) => version.token),
        ];
      }
      if (next !== group.selected) group.onChange(next);
    }
  };

  return (
    <div>
      <div className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1.5 pb-3">
        <p aria-live="polite" className="mr-auto text-sm text-zinc-300">
          {total}
        </p>
        {ranks.length > 1 && (
          <div
            role="group"
            aria-label="Set all chosen to"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span aria-hidden className="text-xs text-zinc-400">
              Set all chosen to
            </span>
            {ranks.map(({ rank, name }) => (
              <button key={rank} type="button" onClick={() => setQuality(rank)} className="btn-sm">
                {name}
              </button>
            ))}
            <button type="button" onClick={() => setQuality()} className="btn-sm">
              {ranks.length > 2 ? 'Every quality' : 'Both'}
            </button>
          </div>
        )}
        {anyChosen && (
          <button
            type="button"
            onClick={() => groups.forEach((group) => group.onChange([]))}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            Clear all
          </button>
        )}
      </div>
      {parsed.map(({ group, items }) => (
        <GroupSection key={group.key} group={group} items={items} />
      ))}
    </div>
  );
}

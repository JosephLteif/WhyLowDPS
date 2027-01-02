'use client';

import { useEffect, useState } from 'react';
import WowheadHover from './WowheadHover';

interface RaidBuffEntry {
  id: string;
  label: string;
  sourceLabel?: string;
  sourceDescription?: string;
  disabled?: boolean;
  spellId: number;
  icon: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface RaidBuffGridProps {
  title?: string;
  entries: RaidBuffEntry[];
  onSelectAll?: () => void;
  onClear?: () => void;
}

const SPELL_ICON_CACHE = new Map<number, string>();
const SOURCE_TOOLTIPS: Record<string, string> = {
  override: 'Included in your SimC export.',
  manual: 'Set manually by the user.',
  default: 'Taken from the default settings.',
};

function useSpellIcons(spellIds: number[]) {
  const [icons, setIcons] = useState<Map<number, string>>(new Map());
  const depKey = spellIds.join(',');

  useEffect(() => {
    const missing = spellIds.filter((id) => id > 0 && !SPELL_ICON_CACHE.has(id));
    if (missing.length === 0) {
      setIcons(new Map(SPELL_ICON_CACHE));
      return;
    }

    let cancelled = false;
    Promise.all(
      missing.map(async (id) => {
        try {
          const res = await fetch(
            `https://nether.wowhead.com/tooltip/spell/${id}?dataEnv=1&locale=0`
          );
          if (!res.ok) return;
          const data = await res.json();
          if (data?.icon) SPELL_ICON_CACHE.set(id, data.icon);
        } catch {
          // Ignore fetch failures and keep fallback icon.
        }
      })
    ).then(() => {
      if (!cancelled) setIcons(new Map(SPELL_ICON_CACHE));
    });

    return () => {
      cancelled = true;
    };
  }, [depKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return icons;
}

export default function RaidBuffGrid({ title, entries, onSelectAll, onClear }: RaidBuffGridProps) {
  const spellIcons = useSpellIcons(entries.map((entry) => entry.spellId || 0));

  return (
    <div className="space-y-3">
      {(onSelectAll || onClear) && (
        <div className="flex items-center gap-2">
          {title && <p className="mr-2 text-base font-medium text-zinc-100">{title}</p>}
          {onSelectAll && (
            <button type="button" onClick={onSelectAll} className="btn-sm">
              All
            </button>
          )}
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {entries.map((entry) => (
          <label
            key={entry.id}
            className={`has-focus-visible:ring-gold/60 inline-flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-sm font-medium transition-colors has-focus-visible:ring-2 ${
              entry.checked
                ? 'border-gold/40 bg-gold/[0.08] text-gold'
                : 'border-border bg-surface-2 text-zinc-300 hover:border-zinc-500 hover:text-white'
            } ${entry.disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <input
              type="checkbox"
              checked={entry.checked}
              onChange={(e) => entry.onChange(e.target.checked)}
              disabled={entry.disabled}
            />
            <WowheadHover
              kind="spell"
              id={entry.spellId}
              className="inline-flex min-h-10 cursor-[inherit] items-center gap-2"
            >
              <img
                src={`https://wow.zamimg.com/images/wow/icons/large/${spellIcons.get(entry.spellId) || entry.icon}.jpg`}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.dataset.fallbackApplied === '1') return;
                  img.dataset.fallbackApplied = '1';
                  img.src = `https://wow.zamimg.com/images/wow/icons/large/${entry.icon}.jpg`;
                }}
                alt=""
                className="h-[22px] w-[22px] shrink-0 rounded-[4px]"
              />
              {entry.label}
            </WowheadHover>
            {entry.sourceLabel && (
              <span
                className="text-2xs text-zinc-300"
                title={
                  entry.sourceDescription || SOURCE_TOOLTIPS[entry.sourceLabel] || entry.sourceLabel
                }
              >
                {entry.sourceLabel}
              </span>
            )}
          </label>
        ))}
      </div>
    </div>
  );
}

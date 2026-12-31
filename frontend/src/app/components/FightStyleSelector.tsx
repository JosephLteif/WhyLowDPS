'use client';

import { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDismissOnOutside } from '../lib/useDismissOnOutside';

const FIGHT_STYLES = [
  { value: 'Patchwerk', label: 'Patchwerk', desc: 'Pure single-target with no movement.' },
  {
    value: 'CastingPatchwerk',
    label: 'Casting Patchwerk',
    desc: 'Single-target focused on uninterrupted casting.',
  },
  {
    value: 'HecticAddCleave',
    label: 'Hectic Add Cleave',
    desc: 'Single-target priority with frequent add waves for cleave.',
  },
  {
    value: 'CleaveAdd',
    label: 'Cleave Add',
    desc: 'Two-target style with regular cleave pressure.',
  },
  {
    value: 'LightMovement',
    label: 'Light Movement',
    desc: 'Mostly stationary with occasional movement windows.',
  },
  {
    value: 'HeavyMovement',
    label: 'Heavy Movement',
    desc: 'Frequent movement that interrupts ideal uptime.',
  },
  {
    value: 'DungeonSlice',
    label: 'Dungeon Slice',
    desc: 'Mythic+ style pull cadence with mixed pack sizes.',
  },
  {
    value: 'DungeonRoute',
    label: 'Dungeon Route',
    desc: 'Route-driven dungeon simulation from scripted pulls.',
  },
  {
    value: 'HelterSkelter',
    label: 'Helter Skelter',
    desc: 'Chaotic encounter with movement, swaps, and disruptions.',
  },
];

interface FightStyleSelectorProps {
  value: string;
  onChange: (value: string) => void;
  allowedValues?: string[];
  /** Puts the description next to the field instead of below it, where there is room. */
  inline?: boolean;
}

export default function FightStyleSelector({ value, onChange, allowedValues, inline = false }: FightStyleSelectorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const availableStyles = Array.isArray(allowedValues) && allowedValues.length > 0
    ? FIGHT_STYLES.filter((fs) => allowedValues.includes(fs.value))
    : FIGHT_STYLES;
  const activeStyle = availableStyles.find((fs) => fs.value === value) || FIGHT_STYLES.find((fs) => fs.value === value);
  const activeLabel = activeStyle?.label ?? value;
  const activeDescription = activeStyle?.desc ?? '';

  useDismissOnOutside(rootRef, open, () => setOpen(false));

  return (
    <div className={inline ? 'flex flex-wrap items-center gap-x-4 gap-y-1.5' : 'space-y-1.5'}>
      <div ref={rootRef} className={inline ? 'relative w-full sm:w-80' : 'relative'}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="input-field flex w-full items-center justify-between text-base font-medium"
        >
          <span>{activeLabel}</span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-300 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            strokeWidth={2}
          />
        </button>
        {open && (
          <div className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto overflow-x-hidden rounded-lg border border-border bg-surface-2 py-1 shadow-lg shadow-black/40">
            {availableStyles.map((fs) => (
              <button
                key={fs.value}
                type="button"
                onClick={() => {
                  onChange(fs.value);
                  setOpen(false);
                }}
                className={`flex w-full flex-col px-3.5 py-2 text-left transition-colors ${
                  fs.value === value
                    ? 'bg-gold/[0.08] text-gold'
                    : 'text-zinc-200 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <span className="text-base">{fs.label}</span>
                <span
                  className={`mt-0.5 text-xs ${
                    fs.value === value ? 'text-gold/90' : 'text-zinc-300'
                  }`}
                >
                  {fs.desc}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {activeDescription && <p className="text-xs text-zinc-300">{activeDescription}</p>}
    </div>
  );
}

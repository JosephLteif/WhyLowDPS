import { useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Coins,
  Crosshair,
  Eye,
  Globe2,
  Hammer,
  Map,
  Pickaxe,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { DungeonCategory } from '../lib/types';

interface CategorySelectorProps {
  category: string;
  onChange: (key: string) => void;
  showRaids: boolean;
  /** Holds the place of the sources until they are known. */
  loading?: boolean;
  categories: { cat: DungeonCategory; instances: unknown[] }[];
}

const ICONS: Record<string, LucideIcon> = {
  mplus: Crosshair,
  'normal-dungeons': Map,
  delves: Pickaxe,
  prey: Eye,
  crafted: Hammer,
  pvp: Shield,
  world_bosses: Globe2,
  bonus_roll: Coins,
};

/** With Raids, as many as a normal season has. */
const PLACEHOLDERS = 8;

export default function CategorySelector({
  category,
  onChange,
  showRaids,
  loading = false,
  categories,
}: CategorySelectorProps) {
  const tabs = useMemo(
    () => [
      ...(showRaids ? [{ key: 'raids', label: 'Raids', icon: Swords }] : []),
      ...categories.map(({ cat }) => ({
        key: cat.key,
        label: cat.label,
        icon: ICONS[cat.key] ?? Sparkles,
      })),
    ],
    [categories, showRaids]
  );

  return (
    <div
      data-tour="drop-finder-category"
      role="group"
      aria-label="Loot source"
      className="grid grid-cols-3 gap-2 lg:grid-cols-5"
    >
      {tabs.map(({ key, label, icon: Icon }) => {
        const active = category === key;
        return (
          <button
            key={key}
            type="button"
            data-tour={`drop-finder-category-${key}`}
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={`card flex min-h-14 flex-col items-center justify-center gap-1 px-1.5 py-2 text-center transition-all sm:flex-row sm:gap-2.5 sm:px-4 ${
              active ? 'border-gold/50 bg-gold/[0.08]' : 'hover:border-gold/20'
            }`}
          >
            <Icon className="text-gold h-5 w-5 shrink-0" strokeWidth={1.65} aria-hidden />
            <span
              className={`text-xs leading-tight font-semibold sm:text-base ${
                active ? 'text-gold' : 'text-white'
              }`}
            >
              {label}
            </span>
          </button>
        );
      })}
      {loading &&
        Array.from({ length: PLACEHOLDERS }, (_, index) => (
          <div key={index} aria-hidden className="card min-h-14" />
        ))}
    </div>
  );
}

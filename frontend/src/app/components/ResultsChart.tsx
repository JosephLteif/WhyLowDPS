'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { abilityDisplayName } from '../lib/ability-name';
import { useSpellIcons } from '../lib/useWowheadIcons';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import WowIcon from './shared/WowIcon';

interface Ability {
  name: string;
  portion_dps: number;
  school: string;
  spell_id?: number;
  children?: Ability[];
}

interface ResultsChartProps {
  dps: number;
  abilities: Ability[];
}

const MAX_ABILITIES = 15;
const MAX_PARTS = 40;
/** How far the parts of an ability are indented, in pixels. */
const PART_INDENT = 28;

const SCHOOL_COLORS: Record<string, string> = {
  physical: '#D4A843',
  holy: '#F5E6A3',
  fire: '#EF6461',
  nature: '#6BCB77',
  frost: '#6CB4EE',
  shadow: '#B07CD8',
  arcane: '#E88AED',
};

/** Icon for abilities without a spell of their own, such as auto attacks. */
function fallbackIcon(name: string): string {
  return /^(auto_attack|melee)/i.test(name) ? 'inv_sword_04' : 'inv_misc_questionmark';
}

function share(part: number, whole: number): number {
  return whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
}

function AbilityRow({
  ability,
  icon,
  totalDps,
  barWidth,
  isPart = false,
  isOpen,
  onToggle,
}: {
  ability: Ability;
  icon?: string;
  totalDps: number;
  barWidth: string;
  isPart?: boolean;
  isOpen?: boolean;
  onToggle?: () => void;
}) {
  const color = SCHOOL_COLORS[ability.school] || SCHOOL_COLORS.physical;
  const name = abilityDisplayName(ability.name);
  const numberColor = isPart ? 'text-zinc-300' : 'text-zinc-100';

  return (
    <div
      className={`group relative flex items-center gap-3 pr-3 text-sm ${isPart ? 'h-7' : 'h-8'} ${
        onToggle ? 'cursor-pointer' : ''
      }`}
      style={isPart ? { marginLeft: PART_INDENT } : undefined}
      onClick={() => {
        // Dragging over a name selects it, so it should not also open the row.
        if (!window.getSelection()?.toString()) onToggle?.();
      }}
    >
      <div
        data-testid="ability-bar"
        className={`absolute left-0 rounded-r border-l-[3px] transition-[background-color] ${
          isPart ? 'inset-y-0.5' : 'inset-y-0'
        } bg-[color-mix(in_srgb,var(--school)_12%,transparent)] group-hover:bg-[color-mix(in_srgb,var(--school)_20%,transparent)]`}
        style={{
          ['--school' as string]: color,
          borderColor: `color-mix(in srgb, ${color} 60%, transparent)`,
          width: barWidth,
        }}
      />
      <div className="relative flex min-w-0 flex-1 items-center gap-2 pl-2.5">
        {!isPart && (
          <span className="flex h-5 w-4 shrink-0 items-center justify-center">
            {onToggle && (
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`Parts of ${name}`}
                className="flex h-5 w-4 items-center justify-center rounded text-zinc-400 group-hover:text-zinc-200"
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${isOpen ? 'rotate-90' : ''}`}
                  strokeWidth={2}
                />
              </button>
            )}
          </span>
        )}
        <a
          href={ability.spell_id ? `https://www.wowhead.com/spell=${ability.spell_id}` : undefined}
          data-wowhead={ability.spell_id ? `spell=${ability.spell_id}` : undefined}
          onClick={(e) => e.preventDefault()}
          aria-hidden="true"
          tabIndex={-1}
          className="shrink-0"
        >
          <WowIcon
            icon={icon || fallbackIcon(ability.name)}
            className={`rounded ${isPart ? 'h-5 w-5' : 'h-6 w-6'}`}
          />
        </a>
        <span
          className={`truncate select-text ${isPart ? 'text-zinc-300' : 'font-medium text-zinc-100'}`}
        >
          {name}
        </span>
      </div>
      <span className={`relative w-16 shrink-0 text-right tabular-nums ${numberColor}`}>
        {Math.round(ability.portion_dps).toLocaleString()}
      </span>
      <span className="relative w-14 shrink-0 text-right text-zinc-400 tabular-nums">
        {(share(ability.portion_dps, totalDps) * 100).toFixed(1)}%
      </span>
    </div>
  );
}

export default function ResultsChart({ dps, abilities }: ResultsChartProps) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const safeAbilities = (Array.isArray(abilities) ? abilities : []).filter(
    (a) => a && Number.isFinite(Number(a.portion_dps))
  );
  const totalDps = dps || safeAbilities.reduce((s, a) => s + Number(a.portion_dps || 0), 0);
  const top = safeAbilities.slice(0, MAX_ABILITIES);
  const maxDps = top.length > 0 ? top[0].portion_dps : 1;
  const spellIds = top.flatMap((a) => [
    a.spell_id || 0,
    ...(a.children?.map((c) => c.spell_id || 0) ?? []),
  ]);
  const tooltipDepKey = spellIds
    .filter((id) => Number.isFinite(id) && id > 0)
    .sort((a, b) => a - b)
    .join(',');
  const icons = useSpellIcons(spellIds);
  useWowheadTooltips([tooltipDepKey, expanded]);

  const toggle = (index: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  return (
    <div>
      <div className="mb-2 flex items-center gap-3 pr-3 text-xs text-zinc-400">
        <span className="flex-1 pl-2.5">Ability</span>
        <span className="w-16 text-right">DPS</span>
        <span className="w-14 text-right">Share</span>
      </div>
      <div className="space-y-1">
        {top.map((ability, i) => {
          const parts = ability.children ?? [];
          const isOpen = expanded.has(i);
          const width = share(ability.portion_dps, maxDps) * 100;
          return (
            <div key={i}>
              <AbilityRow
                ability={ability}
                icon={ability.spell_id ? icons.get(ability.spell_id) : undefined}
                totalDps={totalDps}
                barWidth={`${width}%`}
                isOpen={isOpen}
                onToggle={parts.length > 0 ? () => toggle(i) : undefined}
              />
              {isOpen &&
                parts.slice(0, MAX_PARTS).map((part, partIndex) => (
                  <AbilityRow
                    key={partIndex}
                    isPart
                    ability={part}
                    icon={part.spell_id ? icons.get(part.spell_id) : undefined}
                    totalDps={totalDps}
                    // A share of the parent's own bar, so the parts add up to its length.
                    barWidth={`${width * share(part.portion_dps, ability.portion_dps)}%`}
                  />
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

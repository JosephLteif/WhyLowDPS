'use client';

import type { ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import FightStyleSelector from '../FightStyleSelector';
import { getFightStyleParamRules } from '../../lib/fight-style';

interface FightControlsProps {
  fightStyle: string;
  onFightStyleChange: (value: string) => void;
  fightLength: number;
  onFightLengthChange: (value: number) => void;
  targetCount: number;
  onTargetCountChange: (value: number) => void;
  allowedStyles?: string[];
  /** Shown under a field, e.g. to say where its value comes from. */
  notes?: Partial<Record<'fightStyle' | 'fightLength' | 'targetCount', ReactNode>>;
}

const FIGHT_LENGTH_PRESETS = [180, 300, 480];

const formatFightLength = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function FightRow({
  label,
  note,
  children,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-[5rem_minmax(0,1fr)]">
      <span className="text-sm text-zinc-300 sm:pt-2.5">{label}</span>
      <div className="min-w-0 space-y-1.5">
        {children}
        {note}
      </div>
    </div>
  );
}

/** Style, length and bosses. Shared by the sim pages and the defaults in Settings. */
export default function FightControls({
  fightStyle,
  onFightStyleChange,
  fightLength,
  onFightLengthChange,
  targetCount,
  onTargetCountChange,
  allowedStyles,
  notes,
}: FightControlsProps) {
  const { usesFightLength, usesTargetCount } = getFightStyleParamRules(fightStyle);

  return (
    <div className="space-y-4">
      <FightRow label="Style" note={notes?.fightStyle}>
        <FightStyleSelector
          value={fightStyle}
          onChange={onFightStyleChange}
          allowedValues={allowedStyles}
          inline
        />
      </FightRow>
      {usesFightLength && (
        <FightRow label="Length" note={notes?.fightLength}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex gap-1.5">
              {FIGHT_LENGTH_PRESETS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  aria-pressed={fightLength === seconds}
                  onClick={() => onFightLengthChange(seconds)}
                  className={`min-h-10 rounded-lg border px-3.5 text-sm font-medium tabular-nums transition-colors ${
                    fightLength === seconds
                      ? 'border-gold/40 bg-gold/[0.08] text-gold'
                      : 'border-border bg-surface-2 text-zinc-200 hover:border-zinc-500 hover:text-white'
                  }`}
                >
                  {formatFightLength(seconds)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Fight length"
                aria-valuetext={formatFightLength(fightLength)}
                min={30}
                max={600}
                step={30}
                value={fightLength}
                onChange={(e) => onFightLengthChange(Number(e.target.value))}
                className="accent-gold w-52"
              />
              <span className="w-12 text-sm text-white tabular-nums">
                {formatFightLength(fightLength)}
              </span>
            </div>
          </div>
        </FightRow>
      )}
      {usesTargetCount && (
        <FightRow label="Bosses" note={notes?.targetCount}>
          <div className="border-border bg-surface-2 flex w-fit items-center rounded-lg border">
            <button
              type="button"
              aria-label="Fewer bosses"
              disabled={targetCount <= 1}
              onClick={() => onTargetCountChange(targetCount - 1)}
              className="flex h-10 w-10 items-center justify-center text-zinc-200 hover:text-white disabled:text-zinc-600"
            >
              <Minus className="h-4 w-4" strokeWidth={2} aria-hidden />
            </button>
            <span
              aria-live="polite"
              aria-label={`${targetCount} ${targetCount === 1 ? 'boss' : 'bosses'}`}
              className="w-8 text-center text-sm font-semibold text-white tabular-nums"
            >
              {targetCount}
            </span>
            <button
              type="button"
              aria-label="More bosses"
              disabled={targetCount >= 10}
              onClick={() => onTargetCountChange(targetCount + 1)}
              className="flex h-10 w-10 items-center justify-center text-zinc-200 hover:text-white disabled:text-zinc-600"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden />
            </button>
          </div>
        </FightRow>
      )}
      {!usesFightLength && !usesTargetCount && (
        <p className="text-sm text-zinc-300 sm:pl-24">
          This style sets its own length and number of enemies.
        </p>
      )}
    </div>
  );
}

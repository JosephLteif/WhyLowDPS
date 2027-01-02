import type { TrinketOutcome } from '../../lib/trinket-results';

export interface BarScale {
  min: number;
  max: number;
}

/** One scale for a list, with the current gear at zero. */
export function buildBarScale(deltas: number[]): BarScale {
  return { min: Math.min(0, ...deltas), max: Math.max(0, ...deltas) };
}

const FILL: Record<TrinketOutcome, string> = {
  upgrade: 'bg-emerald-500',
  even: 'bg-zinc-500',
  downgrade: 'bg-red-500',
};

export const OUTCOME_TEXT: Record<TrinketOutcome, string> = {
  upgrade: 'text-emerald-400',
  even: 'text-zinc-300',
  downgrade: 'text-red-400',
};

/** Starts at the current gear: gains grow to the right, losses to the left. */
export default function DpsChangeBar({
  delta,
  scale,
  outcome,
  className = 'h-3.5',
}: {
  delta: number;
  scale: BarScale;
  outcome: TrinketOutcome;
  className?: string;
}) {
  const range = scale.max - scale.min || 1;
  const zero = (-scale.min / range) * 100;
  const width = (Math.abs(delta) / range) * 100;
  return (
    <span aria-hidden="true" className={`relative block ${className}`}>
      <span
        className="absolute -inset-y-1.5 w-px bg-zinc-600"
        style={{ left: `min(${zero}%, calc(100% - 1px))` }}
      />
      <span
        className={`absolute inset-y-0 min-w-0.5 ${delta < 0 ? 'rounded-l' : 'rounded-r'} ${FILL[outcome]}`}
        style={{ left: `${delta < 0 ? zero - width : zero}%`, width: `${width}%` }}
      />
    </span>
  );
}

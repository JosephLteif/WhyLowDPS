'use client';

import { Children, type ReactNode, useId } from 'react';
import Switch from './Switch';

interface ToggleOptionCardProps {
  checked: boolean;
  onToggle: () => void;
  title: string;
  description: string;
  disabled?: boolean;
  /** Extra controls or text below the description. */
  note?: ReactNode;
}

/** An on/off setting. A click anywhere on the card flips it. */
export default function ToggleOptionCard({
  checked,
  onToggle,
  title,
  description,
  disabled = false,
  note,
}: ToggleOptionCardProps) {
  const id = useId();
  return (
    <div
      className={`relative min-w-0 rounded-lg border px-3.5 py-3 transition-colors ${
        checked ? 'border-gold/40 bg-gold/[0.08]' : 'border-border bg-surface-2'
      } ${disabled ? '' : checked ? 'hover:border-gold/70' : 'hover:border-zinc-500'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          id={`${id}-title`}
          className={`text-sm font-medium ${disabled ? 'text-zinc-400' : 'text-zinc-100'}`}
        >
          {title}
        </span>
        <Switch
          checked={checked}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`}
          onClick={onToggle}
          disabled={disabled}
          // Stretches the button over the whole card.
          className="after:absolute after:inset-0 after:rounded-lg"
        />
      </div>
      <p id={`${id}-description`} className="mt-1 text-xs text-zinc-300">
        {description}
      </p>
      {/* Above the stretched button, so controls in it keep working. */}
      {note ? <div className="text-2xs relative z-10 mt-2 w-fit">{note}</div> : null}
    </div>
  );
}

const COLUMNS: Record<number, string> = {
  1: 'max-w-2xl',
  2: 'sm:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'sm:grid-cols-2 xl:grid-cols-4',
};

/** Lays cards out in equal columns without leaving one alone on a row. */
export function ToggleOptionGrid({ children }: { children: ReactNode }) {
  const cards = Children.toArray(children);
  return (
    <div className={`grid gap-2 ${COLUMNS[cards.length] ?? 'sm:grid-cols-2 lg:grid-cols-3'}`}>
      {cards}
    </div>
  );
}

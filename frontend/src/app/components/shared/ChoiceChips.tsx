import { type ReactNode, useId } from 'react';

export interface Choice {
  key: string;
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** A label with its choices right next to it. Real inputs, so the arrow keys and Space work. */
export default function ChoiceChips({
  label,
  type,
  choices,
}: {
  label: string;
  type: 'radio' | 'checkbox';
  choices: Choice[];
}) {
  const id = useId();
  return (
    <div
      role={type === 'radio' ? 'radiogroup' : 'group'}
      aria-labelledby={id}
      className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]"
    >
      <span id={id} className="text-sm text-zinc-300 sm:pt-2">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <label
            key={choice.key}
            className={`has-focus-visible:ring-gold/60 relative inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors has-focus-visible:ring-2 ${
              choice.checked
                ? 'border-gold/40 bg-gold/[0.08] text-gold'
                : 'border-border bg-surface-2 text-zinc-200 hover:border-zinc-500 hover:text-white'
            }`}
          >
            <input
              type={type}
              name={type === 'radio' ? id : undefined}
              checked={choice.checked}
              onChange={(event) => choice.onChange(event.target.checked)}
              className={type === 'radio' ? 'sr-only' : ''}
            />
            {choice.label}
          </label>
        ))}
      </div>
    </div>
  );
}

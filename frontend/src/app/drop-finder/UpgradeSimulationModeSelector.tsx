import { useId, type ReactNode } from 'react';

export type UpgradeSimulationMode = 'current' | 'highest' | 'both';

export interface SimLevel {
  /** Track and step, such as "Hero 1/6". */
  label: string;
  ilvl: string;
}

export default function UpgradeSimulationModeSelector({
  value,
  onChange,
  current,
  highest,
  currentLabel = 'As dropped',
  legend = 'Item level to sim',
  action,
}: {
  value: UpgradeSimulationMode;
  onChange: (value: UpgradeSimulationMode) => void;
  /** Left out where no drop is picked yet, such as in Settings. */
  current?: SimLevel;
  highest?: SimLevel;
  currentLabel?: string;
  legend?: ReactNode;
  action?: ReactNode;
}) {
  const id = useId();
  const options = [
    {
      value: 'current',
      label: currentLabel,
      ilvl: current?.ilvl,
      detail: current?.label ?? 'The level the item drops at',
    },
    {
      value: 'highest',
      label: 'Fully upgraded',
      ilvl: highest?.ilvl,
      detail: highest?.label ?? 'The top level of its upgrade track',
    },
    {
      value: 'both',
      label: 'Both',
      ilvl: current && highest ? `${current.ilvl} and ${highest.ilvl}` : undefined,
      detail: 'Sims each item twice',
    },
  ] as const;

  return (
    <fieldset className="relative">
      <legend className="label-text">{legend}</legend>
      {action && <div className="absolute top-0 right-0">{action}</div>}
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <label
              key={option.value}
              className={`has-[:focus-visible]:ring-gold/60 flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 transition-colors has-[:focus-visible]:ring-2 ${
                active
                  ? 'border-gold/40 bg-gold/[0.08]'
                  : 'border-border bg-surface-2 hover:border-zinc-600'
              }`}
            >
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={active}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className="min-w-0">
                <span
                  className={`block text-base leading-tight font-semibold ${active ? 'text-gold' : 'text-zinc-100'}`}
                >
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs text-zinc-300">{option.detail}</span>
              </span>
              {option.ilvl && (
                <span className="shrink-0 text-sm font-semibold text-zinc-100 tabular-nums">
                  ilvl {option.ilvl}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

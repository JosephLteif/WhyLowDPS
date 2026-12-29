import type { ButtonHTMLAttributes } from 'react';

interface SwitchTrackProps {
  checked: boolean;
  /** Track and knob colors while on, for the few switches that are not gold. */
  activeClassName?: string;
  activeKnobClassName?: string;
}

/** Only the drawing, for a button that has more in it than the switch. */
export function SwitchTrack({
  checked,
  activeClassName = 'bg-gold',
  activeKnobClassName = 'bg-bg',
}: SwitchTrackProps) {
  // No border: it would push the knob off center while the switch is off.
  return (
    <span
      aria-hidden="true"
      className={`flex h-5 w-9 shrink-0 items-center rounded-full px-[3px] transition-colors ${
        checked ? activeClassName : 'bg-zinc-700'
      }`}
    >
      <span
        className={`h-3.5 w-3.5 rounded-full transition motion-reduce:transition-none ${
          checked ? `translate-x-4 ${activeKnobClassName}` : 'bg-zinc-300'
        }`}
      />
    </span>
  );
}

type SwitchProps = SwitchTrackProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-pressed' | 'children'>;

export default function Switch({
  checked,
  activeClassName,
  activeKnobClassName,
  className = '',
  ...props
}: SwitchProps) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      className={`focus-visible:ring-gold/60 focus-visible:ring-offset-bg shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      {...props}
    >
      <SwitchTrack
        checked={checked}
        activeClassName={activeClassName}
        activeKnobClassName={activeKnobClassName}
      />
    </button>
  );
}

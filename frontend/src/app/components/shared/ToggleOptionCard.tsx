'use client';

import { type ReactNode, useId } from 'react';
import Switch from './Switch';

interface ToggleOptionCardProps {
  checked: boolean;
  onToggle: () => void;
  title: string;
  description: string;
  disabled?: boolean;
  titleClassName?: string;
  descriptionClassName?: string;
  activeClassName?: string;
  activeKnobClassName?: string;
  note?: ReactNode;
}

export default function ToggleOptionCard({
  checked,
  onToggle,
  title,
  description,
  disabled = false,
  titleClassName = 'text-base font-medium text-zinc-100 transition-colors group-hover:text-white',
  descriptionClassName = 'text-xs text-zinc-300',
  activeClassName,
  activeKnobClassName,
  note,
}: ToggleOptionCardProps) {
  const id = useId();
  return (
    <div className="group flex flex-1 items-center gap-3">
      <Switch
        checked={checked}
        activeClassName={activeClassName}
        activeKnobClassName={activeKnobClassName}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onClick={onToggle}
        disabled={disabled}
      />
      <div>
        <span id={`${id}-title`} className={titleClassName}>
          {title}
        </span>
        <p id={`${id}-description`} className={descriptionClassName}>
          {description}
        </p>
        {note ? <div className="text-2xs mt-1">{note}</div> : null}
      </div>
    </div>
  );
}

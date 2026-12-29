'use client';

import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDismissOnOutside } from '../../lib/useDismissOnOutside';
import { useWowheadTooltips } from '../../lib/useWowheadTooltips';

interface Option {
  value: string;
  label: string;
  desc?: string;
  icon?: string;
  href?: string;
  wowheadData?: string;
}

interface CustomSelectProps {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  /** Name for screen readers. The current value is added to it. */
  ariaLabel?: string;
}

function SelectIconImage({ icon }: { icon: string }) {
  const urls = useMemo(
    () => [
      `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`,
      `https://render.worldofwarcraft.com/icons/56/${icon}.jpg`,
      'https://wow.zamimg.com/images/wow/icons/large/inv_misc_questionmark.jpg',
    ],
    [icon]
  );
  const [srcIndex, setSrcIndex] = useState(0);

  useEffect(() => {
    setSrcIndex(0);
  }, [icon]);

  return (
    <img
      src={urls[srcIndex]}
      alt=""
      className="h-full w-full"
      loading="lazy"
      onError={() => {
        setSrcIndex((current) => (current < urls.length - 1 ? current + 1 : current));
      }}
    />
  );
}

/** A drop-down whose options can have pictures. Without any, it is a normal select. */
export default function CustomSelect({
  value,
  options,
  onChange,
  placeholder = 'Select option...',
  className = '',
  ariaLabel,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((o) => o.value === value);
  useWowheadTooltips([open, options.length, value]);

  useDismissOnOutside(rootRef, open, () => setOpen(false));

  const renderIcon = (opt: Option, sizeClass = 'h-5 w-5') => {
    if (!opt.icon) return null;
    const content = <SelectIconImage icon={opt.icon} />;

    if (opt.href || opt.wowheadData) {
      return (
        <a
          href={opt.href || '#'}
          data-wowhead={opt.wowheadData}
          className={`inline-flex ${sizeClass} shrink-0 overflow-hidden rounded border border-white/15`}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {content}
        </a>
      );
    }

    return (
      <span
        className={`inline-flex ${sizeClass} shrink-0 overflow-hidden rounded border border-white/15`}
      >
        {content}
      </span>
    );
  };

  if (!options.some((option) => option.icon || option.desc)) {
    return (
      <div className={className} data-stop-add="true" onClick={(e) => e.stopPropagation()}>
        <select
          aria-label={ariaLabel}
          value={selected ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className="field-sm w-full"
        >
          {!selected && (
            <option value="" disabled hidden>
              {placeholder}
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === 'Escape') {
      // Only the list closes, not the window it is in.
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const current = rows.indexOf(document.activeElement as HTMLElement);
    const start = current >= 0 ? current : rows.findIndex((row) => row.ariaSelected === 'true');
    const next = current < 0 ? Math.max(start, 0) : start + (event.key === 'ArrowDown' ? 1 : -1);
    rows[Math.min(Math.max(next, 0), rows.length - 1)]?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      data-stop-add="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${selected?.label ?? placeholder}` : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          setOpen(!open);
        }}
        className={`field-sm flex w-full cursor-pointer items-center justify-between gap-2 font-medium ${
          open ? 'border-gold/50' : ''
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected && renderIcon(selected)}
          <span className={`truncate ${selected ? '' : 'text-zinc-400'}`}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
      </div>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="select-menu absolute z-[110] mt-1 max-h-72 w-full overflow-y-auto text-xs"
        >
          {options.map((opt) => (
            <div
              key={opt.value}
              role="option"
              aria-selected={opt.value === value}
              tabIndex={0}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                choose(opt.value);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                choose(opt.value);
              }}
              className="select-option"
            >
              {renderIcon(opt)}
              <span className="min-w-0">
                <span className="block truncate">{opt.label}</span>
                {opt.desc && <span className="text-2xs block text-zinc-400">{opt.desc}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

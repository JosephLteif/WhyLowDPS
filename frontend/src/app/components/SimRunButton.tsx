'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDismissOnOutside } from '../lib/useDismissOnOutside';
import { registerBottomBar } from './shared/NotificationDock';

export type SimTarget = 'pc' | 'modal' | 'both';

export interface SimTargetSetting {
  label: string;
  value: string;
  choices: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export interface SimTargetOption {
  value: SimTarget;
  label: string;
  icon?: ReactNode;
  /** Unknown until the estimate arrives. */
  time?: string;
  cost: string;
  /** For the button, when it should say less than the menu. */
  shortTime?: string;
  shortCost?: string;
  /** Whether the time is only a first guess. */
  rough?: boolean;
  /** Why it cannot be used now. */
  unavailable?: string;
  /** Shown under the option while it is chosen. */
  settings?: SimTargetSetting[];
}

interface SimRunButtonProps {
  children: ReactNode;
  onSubmit: () => void;
  disabled?: boolean;
  submitting?: boolean;
  dataTour?: string;
  target: SimTarget;
  options: SimTargetOption[];
  onTargetChange: (target: SimTarget) => void;
  /** A place that has to be set up before sims can run there. */
  offer?: { label: string; icon: ReactNode; time: string; button: string; onConnect: () => void };
  /** One line at the end of the menu. Its buttons call `leaveMenu` before they open a window. */
  note: (leaveMenu: () => void) => ReactNode;
}

/** The launch button. Its right side says where the sim runs, and opens the menu to change it. */
export default function SimRunButton(props: SimRunButtonProps) {
  const { options, target } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  /** Its buttons go away, and a window gives the focus back to where it was. */
  const leaveMenu = () => {
    toggleRef.current?.focus();
    setOpen(false);
  };
  const note = open && props.note(leaveMenu);
  const off = props.disabled || props.submitting;
  const chosen = options.find((option) => option.value === target) ?? options[0];
  const time = chosen.shortTime ?? chosen.time;
  const cost = chosen.shortCost ?? chosen.cost;
  useDismissOnOutside(rootRef, open, () => setOpen(false));

  return (
    <div ref={rootRef} className="relative flex w-full">
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          props.onSubmit();
        }}
        disabled={off}
        data-tour={props.dataTour}
        className="btn-primary flex min-w-0 flex-1 items-center justify-center gap-2 rounded-r-none py-3 text-sm"
      >
        {props.children}
      </button>
      <button
        ref={toggleRef}
        type="button"
        aria-label={`Runs on ${[chosen.label, time, target !== 'pc' && cost]
          .filter(Boolean)
          .join(', ')}. Change`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        disabled={off}
        className="btn-primary flex shrink-0 items-center justify-center gap-2 rounded-l-none border-l-black/20 px-3 py-3 text-sm sm:px-4"
      >
        {!off && (
          <span className="tabular-nums">
            {chosen.label}
            {time && <span className="hidden font-medium sm:inline">, {time}</span>}
            {target !== 'pc' && <span className="font-medium">, {cost}</span>}
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>

      {open && !off && (
        <div
          id={id}
          ref={registerBottomBar}
          onKeyDown={(event) => {
            // Inside a form, Enter on a choice would start the sim right away, on this PC.
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
              event.preventDefault();
            }
          }}
          className="border-border bg-surface-2 absolute right-0 bottom-full z-50 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border p-2 shadow-xl"
        >
          <fieldset>
            <legend className="px-3 pt-1 pb-2 text-xs font-semibold text-zinc-400">Run on</legend>
            {options.map((option) => {
              const active = option.value === target;
              return (
                <div key={option.value} className={`rounded-lg ${active ? 'bg-surface-3' : ''}`}>
                  <label
                    className={`has-[:focus-visible]:ring-gold/60 flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm has-[:focus-visible]:ring-2 ${
                      option.unavailable
                        ? 'cursor-not-allowed'
                        : 'hover:bg-surface-3 cursor-pointer'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${id}-target`}
                      checked={active}
                      disabled={Boolean(option.unavailable)}
                      onChange={() => props.onTargetChange(option.value)}
                      className="accent-gold"
                    />
                    {option.icon}
                    <span
                      className={`font-semibold ${option.unavailable ? 'text-zinc-400' : 'text-zinc-100'}`}
                    >
                      {option.label}
                    </span>
                    <span
                      className={`ml-auto tabular-nums ${option.unavailable ? 'text-amber-200' : 'text-zinc-300'}`}
                    >
                      {option.unavailable ?? [option.time, option.cost].filter(Boolean).join(', ')}
                    </span>
                  </label>
                  {(active ? (option.settings ?? []) : []).map((setting) => (
                    <div
                      key={setting.label}
                      className="flex items-center justify-between gap-3 px-3 pb-3 text-xs text-zinc-300"
                    >
                      <label htmlFor={`${id}-${setting.label}`}>{setting.label}</label>
                      <select
                        id={`${id}-${setting.label}`}
                        value={setting.value}
                        onChange={(event) => setting.onChange(event.target.value)}
                        className="field-sm w-auto"
                      >
                        {setting.choices.map((choice) => (
                          <option key={choice.value} value={choice.value}>
                            {choice.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              );
            })}
          </fieldset>
          {props.offer && (
            <div className="flex min-h-11 items-center gap-3 px-3 text-sm">
              {/* As wide as a radio button, so the names line up. */}
              <span className="w-4.5 shrink-0" aria-hidden />
              {props.offer.icon}
              <span className="font-semibold text-zinc-100">{props.offer.label}</span>
              <span className="ml-auto text-zinc-300 tabular-nums">{props.offer.time}</span>
              <button
                type="button"
                aria-label={`${props.offer.button} ${props.offer.label}`}
                onClick={() => {
                  leaveMenu();
                  props.offer?.onConnect();
                }}
                className="btn-sm"
              >
                {props.offer.button}
              </button>
            </div>
          )}
          {note && (
            <p className="border-border mt-2 border-t px-3 pt-2.5 pb-1 text-xs text-zinc-300">
              {note}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

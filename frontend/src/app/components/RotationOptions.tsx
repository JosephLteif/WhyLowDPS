'use client';

import { useId, useState } from 'react';
import {
  DEFAULT_ROTATION,
  findRotation,
  ROTATION_OPTIONS,
  supportsRotationChoice,
} from '../lib/rotation';
import SetupSection from './shared/SetupSection';
import { useSimContext } from './SimContext';

/** Which rotation the sim plays. Hidden for healers, because SimC cannot sim them this way. */
export default function RotationOptions() {
  const [isOpen, setIsOpen] = useState(false);
  const groupName = useId();
  const { rotation, setRotation, simcInput } = useSimContext();

  if (!supportsRotationChoice(simcInput)) return null;
  const selected = findRotation(rotation);

  return (
    <SetupSection
      title="Rotation"
      summary={selected.label}
      open={isOpen}
      onToggle={() => setIsOpen((value) => !value)}
      dataTour="rotation"
    >
      <fieldset>
        <legend className="sr-only">Rotation</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {ROTATION_OPTIONS.map((option) => {
            const checked = option.value === selected.value;
            return (
              <label
                key={option.label}
                className={`focus-within:ring-gold flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition-colors focus-within:ring-2 ${
                  checked
                    ? 'border-gold/40 bg-gold/[0.08]'
                    : 'border-border bg-surface-2 hover:border-zinc-600'
                }`}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={option.value}
                  checked={checked}
                  onChange={() => setRotation(option.value)}
                  className="accent-gold mt-1 shrink-0"
                />
                <span>
                  <span className="block text-sm font-semibold text-zinc-100">{option.label}</span>
                  <span className="mt-1 block text-xs text-zinc-300">{option.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {selected.value !== DEFAULT_ROTATION && (
        <p className="mt-3 text-sm text-zinc-300">
          Expect lower DPS than with the best rotation. Custom <code>actions=</code> lines are
          ignored while this is on.
        </p>
      )}
    </SetupSection>
  );
}

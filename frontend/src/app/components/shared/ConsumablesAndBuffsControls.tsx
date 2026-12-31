'use client';

import type { ReactNode } from 'react';
import ConsumablePicker from './ConsumablePicker';
import RaidBuffGrid from './RaidBuffGrid';
import { RAID_BUFF_MATRIX_OPTIONS, type OptionEntry } from '../../lib/sim-options-catalog';

const CONSUMABLES = [
  { key: 'flask', label: 'Flask' },
  { key: 'potion', label: 'Potion' },
  { key: 'augmentation', label: 'Augmentation rune' },
  { key: 'temporaryEnchant', label: 'Weapon enchant (main hand)' },
  { key: 'food', label: 'Food' },
] as const;

export type ConsumableKey = (typeof CONSUMABLES)[number]['key'];

interface ConsumableField {
  value: string;
  onChange: (value: string) => void;
  multiValues?: string[];
  onMultiChange?: (values: string[]) => void;
  /** Shown under the field, e.g. to say where its value comes from. */
  note?: ReactNode;
}

interface BuffState {
  checked: boolean;
  disabled?: boolean;
  sourceLabel?: string;
  sourceDescription?: string;
}

interface ConsumablesAndBuffsControlsProps {
  mode?: 'single' | 'multi';
  options: Record<ConsumableKey, OptionEntry[]>;
  fields: Record<ConsumableKey, ConsumableField>;
  beforeConsumables?: ReactNode;
  buffState: (key: string) => BuffState;
  onBuffChange: (key: string, checked: boolean) => void;
  onAllBuffsChange: (checked: boolean) => void;
}

/** Shared by the sim pages and the defaults in Settings. */
export default function ConsumablesAndBuffsControls({
  mode = 'single',
  options,
  fields,
  beforeConsumables,
  buffState,
  onBuffChange,
  onAllBuffsChange,
}: ConsumablesAndBuffsControlsProps) {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <p className="text-base font-medium text-zinc-100">Consumables</p>
        {beforeConsumables}
        <div
          className={
            mode === 'multi'
              ? 'grid gap-3 lg:grid-cols-2'
              : // At most three per row, and never too narrow for the longest item name.
                'grid grid-cols-[repeat(auto-fill,minmax(max(min(100%,19.5rem),32%),1fr))] gap-x-3 gap-y-3.5'
          }
        >
          {CONSUMABLES.map(({ key, label }) => {
            const field = fields[key];
            return (
              <div key={key} className="min-w-0 space-y-1.5">
                <ConsumablePicker
                  title={label}
                  label={label}
                  mode={mode}
                  singleValue={field.value}
                  onSingleChange={field.onChange}
                  multiValues={field.multiValues ?? []}
                  onMultiChange={field.onMultiChange ?? (() => {})}
                  options={options[key]}
                />
                {field.note}
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-border/70 space-y-3 border-t pt-4">
        <RaidBuffGrid
          title="Raid buffs"
          entries={RAID_BUFF_MATRIX_OPTIONS.map((buff) => ({
            id: buff.key,
            label: buff.label,
            spellId: buff.spellId || 0,
            icon: buff.icon,
            ...buffState(buff.key),
            onChange: (checked: boolean) => onBuffChange(buff.key, checked),
          }))}
          onSelectAll={() => onAllBuffsChange(true)}
          onClear={() => onAllBuffsChange(false)}
        />
        <p className="text-2xs text-zinc-300">
          If your character provides one of these buffs, SimC may still include it.
        </p>
      </div>
    </div>
  );
}

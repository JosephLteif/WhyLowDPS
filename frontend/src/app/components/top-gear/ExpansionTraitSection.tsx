'use client';

import { useState } from 'react';
import { countTraitSetups, type ExpansionTraits } from '../../lib/expansion-traits';
import SetupSection from '../shared/SetupSection';
import WowIcon from '../shared/WowIcon';

interface ExpansionTraitSectionProps {
  traits: ExpansionTraits | null;
  ticked: number[];
  onChange: (ticked: number[]) => void;
}

/** Lets the player tick other choices of the season's extra trait tree to compare. */
export default function ExpansionTraitSection({
  traits,
  ticked,
  onChange,
}: ExpansionTraitSectionProps) {
  const [open, setOpen] = useState(false);
  if (!traits) return null;

  const setups = countTraitSetups(traits, ticked);
  const summary = !traits.inExport
    ? 'Not in your SimC export'
    : setups > 1
      ? `Comparing ${setups} setups, including your current one`
      : 'Using your current choices';
  const toggle = (id: number) =>
    onChange(ticked.includes(id) ? ticked.filter((other) => other !== id) : [...ticked, id]);

  return (
    <SetupSection
      title={traits.name}
      summary={summary}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      actions={
        setups > 1 ? (
          <button type="button" className="btn-sm" onClick={() => onChange([])}>
            Clear
          </button>
        ) : null
      }
    >
      {!traits.inExport ? (
        <p className="text-sm text-zinc-300">
          We assume you haven&apos;t unlocked {traits.name} yet, so sims run without it. If you
          have, update the SimC addon and export your character again.
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-zinc-300">
            Tick what you want to compare. Every tick adds more combinations. Defensive choices may
            not change your DPS.
          </p>
          {traits.nodes.map((node, index) => (
            <fieldset key={node.id} className="min-w-0">
              <legend className="mb-2 text-sm font-medium text-zinc-100">Choice {index + 1}</legend>
              {node.equippedEntryId === null ? (
                <p className="text-sm text-zinc-400">
                  Not unlocked yet: {node.entries.map((entry) => entry.name).join(', ')}
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {node.entries.map((entry) => {
                    const equipped = entry.id === node.equippedEntryId;
                    return (
                      <label
                        key={entry.id}
                        className={`border-border flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm text-zinc-200 ${
                          equipped ? 'bg-white/[0.04]' : 'cursor-pointer hover:bg-white/[0.04]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="accent-gold h-4 w-4 shrink-0"
                          checked={equipped || ticked.includes(entry.id)}
                          disabled={equipped}
                          onChange={() => toggle(entry.id)}
                        />
                        <WowIcon icon={entry.icon} className="h-6 w-6 shrink-0 rounded" />
                        <span className="min-w-0 flex-1 break-words">{entry.name}</span>
                        {equipped && <span className="text-xs text-zinc-400">Equipped</span>}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          ))}
        </div>
      )}
    </SetupSection>
  );
}

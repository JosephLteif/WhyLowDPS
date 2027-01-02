type LeftOutTrinket = { item_id: number; name: string; ilevel: number };

function readTrinkets(value: unknown): LeftOutTrinket[] {
  return Array.isArray(value) ? value : [];
}

const label = (trinket: LeftOutTrinket) => `${trinket.name} (${trinket.ilevel})`;

/** Lists the trinkets a Trinket Matrix result says nothing about, and why. */
export default function TrinketMatrixNotes({ result }: { result: Record<string, unknown> }) {
  const notPaired = readTrinkets(result.trinkets_not_paired);
  const aboveTarget = readTrinkets(result.trinkets_above_target);
  if (notPaired.length === 0 && aboveTarget.length === 0) return null;

  return (
    <div className="border-border bg-surface-2 space-y-1 rounded-lg border px-4 py-3 text-sm text-zinc-300">
      {notPaired.length > 0 && (
        <p>
          <span className="font-semibold text-zinc-100">
            {notPaired.length} trinkets were not paired.
          </span>{' '}
          They gave the least DPS in the quick test, where each trinket was simmed once next to one
          you wear: {notPaired.map(label).join(', ')}.
        </p>
      )}
      {aboveTarget.length > 0 && (
        <p>
          <span className="font-semibold text-zinc-100">
            Not simmed, because they only drop above the chosen item level:
          </span>{' '}
          {aboveTarget.map(label).join(', ')}.
        </p>
      )}
    </div>
  );
}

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
    <section aria-label="Left out of this sim" className="card space-y-2 p-5 text-sm text-zinc-300">
      <h2 className="section-title">Left out of this sim</h2>
      {notPaired.length > 0 && (
        <p>
          <span className="font-semibold text-zinc-100">
            {notPaired.length}{' '}
            {notPaired.length === 1 ? 'trinket was not paired.' : 'trinkets were not paired.'}
          </span>{' '}
          In a quick test next to the trinket in your first slot, these gave less DPS than the ones
          that were paired: {notPaired.map(label).join(', ')}.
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
    </section>
  );
}

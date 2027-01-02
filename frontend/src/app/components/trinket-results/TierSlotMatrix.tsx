import type { TrinketSimResult } from '../../lib/trinket-results';
import { useDpsMetric } from '../DpsMetricContext';

const TIER_SLOTS = ['head', 'shoulder', 'chest', 'hands', 'legs'] as const;
const TIER_SLOT_LABELS: Record<string, string> = {
  head: 'Head',
  shoulder: 'Shoulder',
  chest: 'Chest',
  hands: 'Hands',
  legs: 'Legs',
};

function deltaToBg(delta: number, maxAbs: number): string {
  if (maxAbs <= 0) return 'rgba(63,63,70,0.35)';
  const normalized = Math.min(1, Math.abs(delta) / maxAbs);
  if (delta >= 0) {
    return `rgba(52, 211, 153, ${0.18 + normalized * 0.42})`;
  }
  return `rgba(248, 113, 113, ${0.18 + normalized * 0.42})`;
}

/** Average change for a tier piece in each slot. */
export default function TierSlotMatrix({ results }: { results: TrinketSimResult[] }) {
  const { label: dpsLabel } = useDpsMetric();
  const tierRows = new Map<number, Record<string, { total: number; count: number }>>();
  let maxAbsTierDelta = 0;
  for (const result of results) {
    const meta = (result.items || []).find((item) => item.heatmap_kind === 'tier') || {};
    const pieceCount =
      typeof meta.tier_pieces === 'number'
        ? meta.tier_pieces
        : (result.items || []).filter((item) => {
            const slot = typeof item.slot === 'string' ? item.slot : '';
            return TIER_SLOTS.includes(slot as (typeof TIER_SLOTS)[number]);
          }).length;
    if (!pieceCount) continue;
    if (!tierRows.has(pieceCount)) {
      tierRows.set(pieceCount, {});
    }
    const row = tierRows.get(pieceCount)!;
    for (const item of result.items || []) {
      const slot = typeof item.slot === 'string' ? item.slot : '';
      if (!TIER_SLOTS.includes(slot as (typeof TIER_SLOTS)[number])) continue;
      if (!row[slot]) row[slot] = { total: 0, count: 0 };
      row[slot].total += result.delta || 0;
      row[slot].count += 1;
      maxAbsTierDelta = Math.max(maxAbsTierDelta, Math.abs(result.delta || 0));
    }
  }

  const tierPieceCounts = [...tierRows.keys()].sort((a, b) => a - b);

  const tierSlotPriority = TIER_SLOTS.map((slot) => {
    let total = 0;
    let count = 0;
    for (const pieceCount of tierPieceCounts) {
      const row = tierRows.get(pieceCount) || {};
      const entry = row[slot];
      if (!entry || entry.count === 0) continue;
      total += entry.total;
      count += entry.count;
    }
    const score = count > 0 ? total / count : Number.NEGATIVE_INFINITY;
    return { slot, score };
  })
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score);

  return (
    <div className="card p-5">
      <h2 className="text-muted mb-3 text-xs font-medium">Tier Slot Impact Matrix</h2>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="overflow-auto">
          <table className="min-w-[560px] border-collapse text-xs">
            <thead>
              <tr>
                <th className="border-border bg-surface-2 border px-3 py-2 text-left text-zinc-300">
                  Tier Pieces
                </th>
                {TIER_SLOTS.map((slot) => (
                  <th
                    key={slot}
                    className="border-border bg-surface-2 border px-3 py-2 text-zinc-300"
                  >
                    {TIER_SLOT_LABELS[slot]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tierPieceCounts.map((count) => {
                const row = tierRows.get(count) || {};
                return (
                  <tr key={count}>
                    <th className="border-border bg-surface-2 border px-3 py-2 text-left font-medium text-zinc-300">
                      {count}p
                    </th>
                    {TIER_SLOTS.map((slot) => {
                      const entry = row[slot];
                      const avg = entry && entry.count > 0 ? entry.total / entry.count : 0;
                      return (
                        <td
                          key={slot}
                          className="border-border border px-3 py-2 text-center text-zinc-100"
                          style={{ backgroundColor: deltaToBg(avg, maxAbsTierDelta) }}
                        >
                          {entry
                            ? `${avg >= 0 ? '+' : ''}${Math.round(avg).toLocaleString()}`
                            : '-'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-border bg-surface-2 rounded-md border p-3">
          <h3 className="text-sm font-semibold text-zinc-200">Best tier slots</h3>
          <p className="mt-1 mb-2 text-xs text-zinc-400">
            Average {dpsLabel} change with a tier piece in each slot. Fill the top slots first.
          </p>
          {tierSlotPriority.length === 0 ? (
            <p className="text-xs text-zinc-400">Not enough tier data yet.</p>
          ) : (
            <ol className="space-y-1.5 text-xs text-zinc-200">
              {tierSlotPriority.map((entry, idx) => (
                <li key={entry.slot} className="flex items-center justify-between gap-2">
                  <span className="text-zinc-300">
                    {idx + 1}. {TIER_SLOT_LABELS[entry.slot]}
                  </span>
                  <span className={entry.score >= 0 ? 'text-emerald-300' : 'text-red-300'}>
                    {entry.score >= 0 ? '+' : ''}
                    {Math.round(entry.score).toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

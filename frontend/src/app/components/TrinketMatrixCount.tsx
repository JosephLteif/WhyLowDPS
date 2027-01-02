import type { PreviewTrinket, TrinketMatrixPreview } from '../lib/useTrinketMatrixPreview';

const names = (trinkets: PreviewTrinket[]) => trinkets.map((trinket) => trinket.name).join(', ');

const trinkets = (count: number) => `${count} ${count === 1 ? 'trinket' : 'trinkets'}`;

/** One entry per highest item level, such as 6 trinkets that stop at 308. */
function groupByItemLevel(list: PreviewTrinket[]): [number, PreviewTrinket[]][] {
  const groups = new Map<number, PreviewTrinket[]>();
  for (const trinket of list) {
    groups.set(trinket.ilevel, [...(groups.get(trinket.ilevel) ?? []), trinket]);
  }
  return [...groups].sort(([a], [b]) => b - a);
}

/** How much the Trinket Matrix will sim, and what it leaves out. */
export default function TrinketMatrixCount({
  preview,
  loading,
  error,
  targetIlevel,
}: {
  preview: TrinketMatrixPreview | null;
  loading: boolean;
  error: string | null;
  targetIlevel: number;
}) {
  // One wrapper for every state, so screen readers announce each change.
  return (
    <div className="!mb-2 space-y-1 text-sm text-zinc-300" role="status">
      {preview ? (
        <PreviewDetails preview={preview} targetIlevel={targetIlevel} />
      ) : error ? (
        <p className="text-red-400">{error}</p>
      ) : (
        <p>{loading ? 'Counting trinkets...' : 'No trinkets to compare with these settings.'}</p>
      )}
    </div>
  );
}

function PreviewDetails({
  preview,
  targetIlevel,
}: {
  preview: TrinketMatrixPreview;
  targetIlevel: number;
}) {
  return (
    <>
      <p>
        <span className="font-semibold text-white tabular-nums">
          {preview.combo_count.toLocaleString()} combos
        </span>{' '}
        from {trinkets(preview.trinket_count)}
      </p>
      {preview.needs_quick_test && (
        <p>
          With more than {preview.max_paired} trinkets, a quick test picks {preview.max_paired} of
          them first. Then every pair of those is simmed. The results list the others.
        </p>
      )}
      {groupByItemLevel(preview.below_target).map(([ilevel, list]) => (
        <p key={ilevel} className="text-zinc-400">
          {trinkets(list.length)} only {list.length === 1 ? 'goes' : 'go'} up to {ilevel}:{' '}
          {names(list)}
        </p>
      ))}
      {preview.above_target.length > 0 && (
        <p className="text-amber-200">
          Not simmed, because they do not drop at {targetIlevel} or lower:{' '}
          {names(preview.above_target)}
        </p>
      )}
    </>
  );
}

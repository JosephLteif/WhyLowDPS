import type { getMythicDungeonBests } from '../../lib/character-panel-utils';

type DungeonBest = ReturnType<typeof getMythicDungeonBests>[number];

/** Lowest rating first, with dungeons that have no run at the top. */
export function sortByRoomToImprove(dungeons: DungeonBest[]): DungeonBest[] {
  const rank = ({ score, level }: DungeonBest) => score ?? (level ? Infinity : -1);
  return [...dungeons].sort((a, b) => {
    const left = rank(a);
    const right = rank(b);
    return left === right ? 0 : left - right;
  });
}

export function runTimeClass(timed: boolean | null): string {
  if (timed === null) return 'text-zinc-300';
  return timed ? 'text-emerald-400' : 'text-red-400';
}

export function runTimeTitle(timed: boolean | null): string | undefined {
  if (timed === null) return undefined;
  return timed ? 'In time' : 'Over time';
}

export default function MythicDungeonBests({
  dungeons,
  seasonLoaded,
}: {
  dungeons: DungeonBest[];
  seasonLoaded: boolean;
}) {
  if (dungeons.length === 0) {
    return <p className="text-sm text-zinc-300">No dungeon runs yet.</p>;
  }

  return (
    <section aria-label="Best run in each dungeon" className="min-w-0">
      {!seasonLoaded && (
        <p className="mb-3 text-xs text-zinc-400">
          Season records are not available right now, so this only shows recent runs.
        </p>
      )}
      <table className="w-full table-fixed text-left text-sm tabular-nums">
        <thead className="text-xs text-zinc-400">
          <tr>
            <th scope="col" className="pb-2 font-medium sm:w-2/5">
              Dungeon
            </th>
            <th scope="col" className="w-12 pb-2 text-right font-medium sm:w-1/5">
              Key
            </th>
            <th scope="col" className="w-16 pb-2 text-right font-medium sm:w-1/5">
              Rating
            </th>
            <th scope="col" className="w-16 pb-2 text-right font-medium sm:w-1/5">
              Time
            </th>
          </tr>
        </thead>
        <tbody>
          {sortByRoomToImprove(dungeons).map((dungeon) => (
            <tr key={dungeon.dungeon} className="border-border border-t hover:bg-white/[0.03]">
              <th scope="row" className="py-2.5 pr-2 font-medium text-white">
                <div className="flex items-center gap-3">
                  {dungeon.imageUrl && (
                    <img
                      src={dungeon.imageUrl}
                      alt=""
                      className="hidden h-8 w-8 shrink-0 rounded object-cover sm:block"
                    />
                  )}
                  <span className="min-w-0 break-words">{dungeon.dungeon}</span>
                </div>
              </th>
              <td className="py-2.5 text-right text-base font-semibold text-white">
                {dungeon.level ? `+${dungeon.level}` : seasonLoaded ? '0' : '-'}
              </td>
              <td className="py-2.5 text-right text-zinc-200">
                {dungeon.score ?? (seasonLoaded && !dungeon.level ? '0' : '-')}
              </td>
              <td className={`py-2.5 text-right font-semibold ${runTimeClass(dungeon.timed)}`}>
                <span title={runTimeTitle(dungeon.timed)}>
                  {dungeon.duration}
                  {dungeon.timed !== null && (
                    <span className="sr-only"> {runTimeTitle(dungeon.timed)}</span>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

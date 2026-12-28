import type { ReactNode } from 'react';
import type { SnapshotSecondaryStat, StatSnapshot } from '../lib/stat-snapshot';

const SECONDARY_STATS = [
  ['Crit', 'crit'],
  ['Haste', 'haste'],
  ['Mastery', 'mastery'],
  ['Versatility', 'versatility'],
] as const;

interface Cell {
  label: string;
  value: string;
  change?: { text: string; direction: number };
  ratings?: string;
}

const whole = (value: number) => Math.round(value).toLocaleString();

function changeBetween(value?: number | null, previous?: number | null, percent = false) {
  if (value == null || previous == null) return undefined;
  const difference = percent
    ? Math.round((value - previous) * 100) / 100
    : Math.round(value) - Math.round(previous);
  if (difference === 0) return { text: 'No change', direction: 0 };
  const size = percent ? `${Math.abs(difference).toFixed(2)}%` : whole(Math.abs(difference));
  return { text: `${difference > 0 ? '+' : '-'}${size}`, direction: Math.sign(difference) };
}

function secondaryCell(
  label: string,
  stat?: SnapshotSecondaryStat | null,
  previous?: SnapshotSecondaryStat | null
): Cell {
  const ratings =
    stat?.rating == null
      ? undefined
      : `${whole(stat.rating)} rating${previous?.rating == null ? '' : `, was ${whole(previous.rating)}`}`;
  if (stat?.percent == null) {
    return {
      label,
      value: stat?.rating == null ? '-' : whole(stat.rating),
      change: changeBetween(stat?.rating, previous?.rating),
    };
  }
  return {
    label,
    value: `${stat.percent.toFixed(2)}%`,
    change: changeBetween(stat.percent, previous?.percent, true),
    ratings,
  };
}

function buildCells(stats: StatSnapshot, previous?: StatSnapshot | null): Cell[] {
  const flat = (label: string, value?: number, before?: number): Cell => ({
    label,
    value: value == null ? '-' : whole(value),
    change: changeBetween(value, before),
  });
  // A different main stat is not a change in the same number.
  const samePrimary = stats.primary?.key === previous?.primary?.key;
  return [
    flat(
      stats.primary?.label ?? 'Main stat',
      stats.primary?.value,
      samePrimary ? previous?.primary?.value : undefined
    ),
    flat('Stamina', stats.stamina?.value, previous?.stamina?.value),
    ...SECONDARY_STATS.map(([label, key]) => secondaryCell(label, stats[key], previous?.[key])),
  ];
}

const CHANGE_TONE: Record<string, string> = {
  '1': 'text-emerald-400',
  '-1': 'text-red-400',
  '0': 'text-zinc-400',
};

interface StatsRowProps {
  title: string;
  note?: string;
  stats?: StatSnapshot | null;
  /** Shows how far each stat moved from these values. */
  comparedWith?: StatSnapshot | null;
  action?: ReactNode;
  error?: string | null;
}

/** Character stats in one row, made to sit inside a panel above the gear. */
export default function StatsRow({
  title,
  note,
  stats,
  comparedWith,
  action,
  error,
}: StatsRowProps) {
  return (
    <div className="border-border/60 border-b px-5 py-4">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
          {note && <p className="text-xs text-zinc-400">{note}</p>}
        </div>
        {action}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-300">
          {error}
        </p>
      )}
      {stats && (
        <dl className="mt-2 grid grid-cols-3 gap-y-3 md:grid-cols-6">
          {buildCells(stats, comparedWith).map((cell) => (
            <div
              key={cell.label}
              title={cell.ratings}
              className="border-border border-l pl-3 first:border-l-0 first:pl-0 max-md:nth-[3n+1]:border-l-0 max-md:nth-[3n+1]:pl-0 md:pl-4"
            >
              <dt className="text-2xs text-zinc-400">{cell.label}</dt>
              <dd className="text-lg font-semibold text-white tabular-nums">{cell.value}</dd>
              {cell.change && (
                <dd
                  className={`text-xs font-medium tabular-nums ${CHANGE_TONE[cell.change.direction]}`}
                >
                  {cell.change.text}
                </dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

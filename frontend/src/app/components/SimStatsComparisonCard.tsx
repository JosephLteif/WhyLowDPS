import type { SnapshotFlatStat, SnapshotPrimaryStat, SnapshotSecondaryStat, StatSnapshot } from '../lib/stat-snapshot';

function formatInteger(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';
  return Math.round(value).toLocaleString();
}

function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';
  return `${value.toFixed(2)}%`;
}

function formatFlat(value: SnapshotFlatStat | null | undefined): string {
  return value ? formatInteger(value.value) : '-';
}

function formatSecondary(value: SnapshotSecondaryStat | null | undefined): string {
  if (!value) return '-';
  if (value.rating != null && value.percent != null) {
    return `${formatInteger(value.rating)} (${formatPercent(value.percent)})`;
  }
  if (value.rating != null) return formatInteger(value.rating);
  if (value.percent != null) return formatPercent(value.percent);
  return '-';
}

function renderDeltaNumber(delta: number | null): string {
  if (delta == null || !Number.isFinite(delta) || delta === 0) return '-';
  const prefix = delta > 0 ? '+' : '';
  return `${prefix}${Math.round(delta).toLocaleString()}`;
}

function renderDeltaPercent(delta: number | null): string {
  if (delta == null || !Number.isFinite(delta) || delta === 0) return '-';
  const prefix = delta > 0 ? '+' : '';
  return `${prefix}${delta.toFixed(2)}%`;
}

function deltaTone(delta: number | null): string {
  if (delta == null || !Number.isFinite(delta) || delta === 0) return 'text-zinc-400';
  return delta > 0 ? 'text-emerald-300' : 'text-red-300';
}

function SecondaryDelta({
  current,
  simulated,
}: {
  current: SnapshotSecondaryStat | null | undefined;
  simulated: SnapshotSecondaryStat | null | undefined;
}) {
  const ratingDelta =
    current?.rating != null && simulated?.rating != null
      ? simulated.rating - current.rating
      : null;
  const percentDelta =
    current?.percent != null && simulated?.percent != null
      ? simulated.percent - current.percent
      : null;

  if (ratingDelta == null && percentDelta == null) {
    return <span className="text-zinc-400">-</span>;
  }

  return (
    <div className="flex flex-col items-end leading-tight">
      <span className={`text-sm tabular-nums ${deltaTone(ratingDelta)}`}>
        {renderDeltaNumber(ratingDelta)}
      </span>
      {percentDelta != null ? (
        <span
          className={`tabular-nums text-xs font-medium opacity-95 ${deltaTone(percentDelta)}`}
        >
          {renderDeltaPercent(percentDelta)}
        </span>
      ) : null}
    </div>
  );
}

function FlatDelta({
  current,
  simulated,
}: {
  current: SnapshotFlatStat | SnapshotPrimaryStat | null | undefined;
  simulated: SnapshotFlatStat | SnapshotPrimaryStat | null | undefined;
}) {
  const currentValue = current?.value ?? null;
  const simulatedValue = simulated?.value ?? null;
  const delta =
    currentValue != null && simulatedValue != null ? simulatedValue - currentValue : null;

  return (
    <span className={`text-sm tabular-nums ${deltaTone(delta)}`}>
      {renderDeltaNumber(delta)}
    </span>
  );
}

export default function SimStatsComparisonCard({
  current,
  simulated,
  title = 'Stats Comparison',
  description,
  framed = true,
  currentLabel = 'Live',
  simulatedLabel = 'Simulated',
}: {
  current?: StatSnapshot | null;
  simulated?: StatSnapshot | null;
  title?: string;
  description?: string;
  framed?: boolean;
  currentLabel?: string;
  simulatedLabel?: string;
}) {
  if (!current && !simulated) return null;

  const primaryLabel = simulated?.primary?.label || current?.primary?.label || 'Main Stat';
  // With only one side there is nothing to compare, so show one column of values.
  const comparing = Boolean(current && simulated);
  const columns = comparing
    ? 'grid-cols-[minmax(0,1.15fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.7fr)]'
    : 'grid-cols-2';
  const rows = [
    {
      label: primaryLabel,
      currentValue: formatInteger(current?.primary?.value),
      simulatedValue: formatInteger(simulated?.primary?.value),
      delta: <FlatDelta current={current?.primary} simulated={simulated?.primary} />,
    },
    {
      label: 'Stamina',
      currentValue: formatFlat(current?.stamina),
      simulatedValue: formatFlat(simulated?.stamina),
      delta: <FlatDelta current={current?.stamina} simulated={simulated?.stamina} />,
    },
    ...(
      [
        ['Crit', 'crit'],
        ['Haste', 'haste'],
        ['Mastery', 'mastery'],
        ['Versatility', 'versatility'],
      ] as const
    ).map(([label, key]) => ({
      label,
      currentValue: formatSecondary(current?.[key]),
      simulatedValue: formatSecondary(simulated?.[key]),
      delta: <SecondaryDelta current={current?.[key]} simulated={simulated?.[key]} />,
    })),
  ];

  return (
    <div className={framed ? 'card overflow-hidden border-border/70 bg-surface/95' : ''}>
      <div className="border-b border-border/60 px-4 py-4 sm:px-5">
        <div className="space-y-1">
          <h3 className="section-title">{title}</h3>
          {description ? (
            <p className="max-w-xl text-xs leading-5 text-zinc-400">{description}</p>
          ) : null}
        </div>
      </div>

      <div className="divide-y divide-border/50">
        <div
          className={`grid ${columns} gap-x-3 px-4 py-3 text-2xs font-semibold text-zinc-400 sm:px-5`}
        >
          <div>Stat</div>
          {current ? <div className="text-right">{currentLabel}</div> : null}
          {simulated ? <div className="text-right">{simulatedLabel}</div> : null}
          {comparing ? <div className="text-right">Difference</div> : null}
        </div>

        {rows.map((row) => (
          <div
            key={row.label}
            className={`grid ${columns} items-center gap-x-3 px-4 py-3 text-sm sm:px-5`}
          >
            <div className="text-zinc-200">{row.label}</div>
            {current ? (
              <div className="text-right tabular-nums text-zinc-200">{row.currentValue}</div>
            ) : null}
            {simulated ? (
              <div className="text-right tabular-nums text-zinc-100">{row.simulatedValue}</div>
            ) : null}
            {comparing ? <div className="text-right tabular-nums">{row.delta}</div> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

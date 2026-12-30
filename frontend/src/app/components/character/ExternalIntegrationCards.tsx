import { ExternalLink, RefreshCw } from 'lucide-react';
import type { IntegrationEnvelope, RaiderIoData, WarcraftLogsData } from '../../lib/api';
import { normalizeEncounterName } from '../../lib/warcraft-logs-guides';
import PanelSection, { DetailRow } from '../shared/PanelSection';

export type CharacterIntegrationState<T> = {
  enabled: boolean;
  loading: boolean;
  refreshing: boolean;
  snapshot: IntegrationEnvelope<T> | null;
  error: string | null;
};

type ProviderCardProps<T> = {
  title: string;
  description: string;
  state: CharacterIntegrationState<T> | null;
  onRefresh?: () => void;
  children?: (data: T) => React.ReactNode;
  profileUrl?: (data: T) => string;
};

function ProviderCard<T>({
  title,
  description,
  state,
  onRefresh,
  children,
  profileUrl,
}: ProviderCardProps<T>) {
  if (!state?.enabled) return null;
  const snapshot = state.snapshot;
  const data = snapshot?.status === 'ok' ? snapshot.data : null;
  const isLoading = state.loading && !snapshot;
  const statusText =
    snapshot?.status === 'not_found' ? 'Character not found.' : 'Data unavailable.';

  return (
    <section
      className="card p-5"
      data-testid={`${title.toLowerCase().replace(/[^a-z]+/g, '-')}-card`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="section-title">{title}</h3>
          <p className="text-2xs mt-1 text-zinc-400">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          {state.refreshing && <span className="text-2xs text-zinc-400">Updating…</span>}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={state.loading || state.refreshing}
              className="rounded border border-white/10 bg-black/20 p-1.5 text-zinc-400 transition-colors hover:text-white disabled:opacity-50"
              aria-label={`Refresh ${title}`}
              title={`Refresh ${title}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${state.refreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <p className="text-2xs text-zinc-400" role="status">
          Loading {title}…
        </p>
      ) : data ? (
        <>
          {children?.(data)}
          {profileUrl && (
            <a
              href={profileUrl(data)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold text-2xs mt-4 inline-flex items-center gap-1 font-semibold hover:underline"
            >
              Open {title} profile <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {state.error && (
            <p className="text-2xs mt-3 text-amber-300" role="status">
              Refresh failed; showing the last successful snapshot.
            </p>
          )}
        </>
      ) : (
        <p className="text-2xs text-zinc-400" role="status">
          {state.error || statusText}
        </p>
      )}
    </section>
  );
}

export function RaiderIoRanks({ ranks }: { ranks: RaiderIoData['ranks'] }) {
  const rows: Array<[string, number | null | undefined]> = [
    ['Realm rank', ranks?.realm],
    ['Region rank', ranks?.region],
    ['World rank', ranks?.world],
  ];
  return (
    <>
      {rows.map(([label, value]) =>
        value === null || value === undefined ? null : (
          <DetailRow key={label} label={label} value={Math.round(value).toLocaleString()} />
        )
      )}
    </>
  );
}

/** Raid achievements with a date, for the raids named. Leave the names out to list them all. */
export function RaiderIoAchievements({
  achievements,
  raidNames,
}: {
  achievements: RaiderIoData['raid_achievements'];
  raidNames?: string[];
}) {
  const shown = raidNames ? new Set(raidNames.map(normalizeEncounterName)) : null;
  const rows = achievements
    .filter(({ raid }) => !shown || shown.has(normalizeEncounterName(raid)))
    .flatMap((achievement) => {
      const raid = formatRaiderIoRaidName(achievement.raid);
      return [
        { title: 'Ahead of the Curve', date: formatDay(achievement.ahead_of_the_curve_at), raid },
        { title: 'Cutting Edge', date: formatDay(achievement.cutting_edge_at), raid },
      ].filter((row) => row.date);
    });
  if (rows.length === 0) return null;

  return (
    <PanelSection title="Raid achievements">
      {rows.map((row) => (
        <div key={`${row.title}-${row.raid}`} className="py-1.5 text-sm">
          <p className="font-semibold text-white">{row.title}</p>
          <p className="text-zinc-400">
            {row.raid}, {row.date}
          </p>
        </div>
      ))}
    </PanelSection>
  );
}

/** One quiet line that says where Raider.IO data comes from and how old it is. */
export function RaiderIoStatus({
  state,
  onRefresh,
}: {
  state: CharacterIntegrationState<RaiderIoData> | null;
  onRefresh?: () => void;
}) {
  if (!state?.enabled) return null;

  const snapshot = state.snapshot;
  const data = snapshot?.status === 'ok' ? snapshot.data : null;
  const updated = data ? formatDay(data.last_crawled_at) : null;
  const busy = state.loading || state.refreshing;
  let text: string;
  if (busy) text = 'Updating Raider.IO…';
  else if (data && state.error) text = 'Raider.IO did not answer, so this is the last saved data.';
  else if (data) text = updated ? `Raider.IO data from ${updated}.` : 'Includes Raider.IO data.';
  else if (snapshot?.status === 'not_found') text = 'This character is not on Raider.IO.';
  else text = 'Raider.IO is not available right now.';

  return (
    <p
      role="status"
      className={`text-xs ${state.error && !busy ? 'text-amber-300' : 'text-zinc-400'}`}
    >
      {text}{' '}
      {onRefresh && !busy && (
        <button
          type="button"
          onClick={onRefresh}
          className="text-gold font-semibold hover:underline"
          aria-label="Refresh Raider.IO"
        >
          Refresh
        </button>
      )}
    </p>
  );
}

export function WarcraftLogsRaidCard({
  warcraftLogs,
  onRefresh,
}: {
  warcraftLogs: CharacterIntegrationState<WarcraftLogsData> | null;
  onRefresh?: () => void;
}) {
  if (!warcraftLogs?.enabled) return null;

  return (
    <div className="grid grid-cols-1 gap-4">
      <ProviderCard
        title="Warcraft Logs"
        description="Recent public reports and latest-zone rankings"
        state={warcraftLogs}
        onRefresh={onRefresh}
        profileUrl={(data) => data.profile_url}
      >
        {(data) => (
          <div className="space-y-3">
            {data.ranking && (
              <div className="text-2xs grid grid-cols-2 gap-2 sm:grid-cols-4">
                <RankingStat
                  label="Best parse"
                  value={formatPercentMetric(data.ranking.best_performance_average)}
                />
                <RankingStat
                  label="Median parse"
                  value={formatPercentMetric(data.ranking.median_performance_average)}
                />
                <RankingStat label="All Stars" value={formatMetric(data.ranking.all_stars)} />
                <RankingStat
                  label="Avg iLvl"
                  value={formatMetric(data.ranking.average_item_level)}
                />
              </div>
            )}
            {data.ranking && (
              <p className="text-2xs text-zinc-400">
                Public Warcraft Logs percentiles for the latest available zone.
              </p>
            )}
            {data.ranking?.zone_name && (
              <p className="text-2xs font-medium text-zinc-300">
                Latest zone: {data.ranking.zone_name}
              </p>
            )}
            {data.reports.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-2xs font-semibold text-zinc-400">Recent public reports</p>
                {data.reports.map((report) => (
                  <a
                    key={report.code}
                    href={report.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:border-gold/30 text-2xs flex items-center justify-between gap-3 rounded border border-white/5 bg-black/20 px-2.5 py-2 transition-colors"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-zinc-200">
                        {report.title || report.code}
                      </span>
                      <span className="text-2xs mt-0.5 block truncate text-zinc-400">
                        {report.zone_name || 'Public report'}
                      </span>
                      {formatReportTimes(report) ? (
                        <span className="text-2xs mt-0.5 block text-zinc-300">
                          {formatReportTimes(report)}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-mono text-zinc-300">{report.code}</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-2xs text-zinc-400">No public reports found.</p>
            )}
          </div>
        )}
      </ProviderCard>
    </div>
  );
}

function RankingStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-h-16 rounded border border-white/15 bg-black/30 px-2.5 py-2">
      <p className="text-2xs font-semibold text-zinc-300">{label}</p>
      <p className="mt-1 text-base font-bold text-white tabular-nums">{value}</p>
    </div>
  );
}

function formatMetric(value: number | null): string {
  return value === null ? '—' : Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

function formatRaiderIoRaidName(value: string): string {
  return value
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' ');
}

function formatDay(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function formatPercentMetric(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

function formatReportTimes(report: WarcraftLogsData['reports'][number]): string | null {
  const start = formatReportTimestamp(report.start_time);
  const end = formatReportTimestamp(report.end_time);
  if (start && end) return `${start} – ${end}`;
  return start || (end ? `Ended ${end}` : null);
}

function formatReportTimestamp(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  const milliseconds = value < 100_000_000_000 ? value * 1_000 : value;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { API_URL, fetchJson } from '../lib/api';
import { pluralize } from '../lib/result-summary';
import { characterHref } from '../lib/routes';
import { useAuth } from './AuthContext';
import { useDpsMetric } from './DpsMetricContext';
import ResultBanner, { type BannerStat } from './ResultBanner';

interface DpsHeroCardProps {
  playerName: string;
  playerClass: string;
  playerRealm?: string;
  playerRegion?: string;
  dps: number;
  dpsError?: number;
  dpsErrorPct?: number;
  fightLength?: number;
  desiredTargets?: number;
  iterations?: number;
  targetError?: number;
  elapsedTime?: number;
  stageTimings?: Array<{ name: string; elapsed: number }>;
  avgIlevel?: number;
  avgIlevelGain?: number;
  /** Optional content rendered under the DPS number */
  children?: React.ReactNode;
}

function useFaction(
  realm: string | undefined,
  name: string | undefined,
  region: string | undefined,
  disabled: boolean
): string | null {
  const [faction, setFaction] = useState<string | null>(null);

  useEffect(() => {
    if (disabled) {
      setFaction(null);
      return;
    }
    if (!realm || !name) return;
    const realmSlug = realm.toLowerCase().replace(/'/g, '').replace(/\s+/g, '-');
    let cancelled = false;
    (async () => {
      try {
        const url = new URL(
          `${API_URL}/api/blizzard/character/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name.toLowerCase())}/profile`,
          window.location.origin
        );
        if (region) url.searchParams.set('region', region.toLowerCase());

        const data = await fetchJson<any>(url.toString());
        if (!cancelled && data.faction) {
          if (typeof data.faction === 'string') {
            setFaction(data.faction.toLowerCase());
          } else if (data.faction.type) {
            setFaction(data.faction.type.toLowerCase());
          }
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [disabled, realm, name, region]);

  return faction;
}

export default function DpsHeroCard({
  playerName,
  playerClass,
  playerRealm,
  playerRegion,
  dps,
  dpsError,
  dpsErrorPct,
  fightLength,
  iterations,
  targetError,
  desiredTargets,
  elapsedTime,
  stageTimings,
  avgIlevel,
  avgIlevelGain,
  children,
}: DpsHeroCardProps) {
  const { lightMode } = useAuth();
  const { label: dpsLabel } = useDpsMetric();
  const faction = useFaction(playerRealm, playerName, playerRegion, lightMode);

  const stats: BannerStat[] = [];
  if (avgIlevel != null) {
    const gain = avgIlevelGain ?? 0;
    stats.push({
      label: 'Item level',
      value: avgIlevel.toFixed(2),
      note: gain !== 0 ? `(${gain > 0 ? '+' : ''}${gain.toFixed(2)})` : undefined,
      noteClassName: gain > 0 ? 'text-emerald-400' : 'text-red-400',
    });
  }
  if (dpsError != null && dpsError > 0) {
    stats.push({
      label: 'Margin of error',
      value: `± ${Math.round(dpsError).toLocaleString()} ${dpsLabel}`,
      note: dpsErrorPct != null ? `${dpsErrorPct}%` : undefined,
    });
  }
  if (fightLength != null) {
    stats.push({ label: 'Fight length', value: formatDuration(fightLength) });
  }
  if (desiredTargets != null && desiredTargets > 0) {
    stats.push({ label: 'Targets', value: pluralize(desiredTargets, 'boss', 'bosses') });
  }
  if (iterations != null && iterations > 0) {
    stats.push({
      label: 'Iterations',
      value: iterations.toLocaleString(),
      note: targetError != null && targetError > 0 ? 'Smart Sim' : undefined,
    });
  }
  if (elapsedTime != null) {
    stats.push({
      label: 'Sim time',
      value: formatElapsed(elapsedTime),
      title: stageTimings?.map((s) => `${s.name}: ${formatElapsed(s.elapsed)}`).join('\n'),
    });
  }

  return (
    <ResultBanner
      name={
        <h1>
          {playerRealm && !lightMode ? (
            <Link
              href={characterHref(playerRegion || 'us', playerRealm, playerName)}
              className="hover:text-gold transition-colors"
            >
              {playerName}
            </Link>
          ) : (
            playerName
          )}
        </h1>
      }
      playerClass={playerClass}
      extra={faction && <span className="text-sm text-zinc-400 capitalize">{faction}</span>}
      value={Math.round(dps).toLocaleString()}
      stats={stats}
    >
      {children}
    </ResultBanner>
  );
}

function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  if (seconds >= 60) return formatDuration(seconds);
  return `${seconds.toFixed(1)}s`;
}

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { API_URL, fetchJson } from '../lib/api';
import { characterHref } from '../lib/routes';
import { CLASS_COLORS } from '../lib/types';
import { useAuth } from './AuthContext';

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
  /** Optional content rendered between the DPS number and the metadata bar */
  children?: React.ReactNode;
}

function classColorFromLabel(label: string | undefined): string | undefined {
  if (!label) return undefined;
  const normalized = label.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!normalized) return undefined;

  const classAliases: Array<[alias: string, classKey: string]> = [
    ['death knight', 'death_knight'],
    ['demon hunter', 'demon_hunter'],
    ['warrior', 'warrior'],
    ['paladin', 'paladin'],
    ['hunter', 'hunter'],
    ['rogue', 'rogue'],
    ['priest', 'priest'],
    ['shaman', 'shaman'],
    ['mage', 'mage'],
    ['warlock', 'warlock'],
    ['monk', 'monk'],
    ['druid', 'druid'],
    ['evoker', 'evoker'],
  ];

  for (const [alias, classKey] of classAliases) {
    if (normalized === alias || normalized.endsWith(` ${alias}`)) {
      return CLASS_COLORS[classKey];
    }
  }

  return undefined;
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
  const hasMetadata =
    (dpsError != null && dpsError > 0) ||
    fightLength != null ||
    (iterations != null && iterations > 0) ||
    elapsedTime != null ||
    avgIlevel != null;

  const faction = useFaction(playerRealm, playerName, playerRegion, lightMode);
  const playerClassColor = classColorFromLabel(playerClass);

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-sm" style={{ color: playerClassColor || undefined }}>
            {playerClass}
            {faction && <span className="ml-2 text-zinc-400 capitalize">{faction}</span>}
          </p>
          <h1 className="page-title mt-1 sm:text-3xl">
            {playerRealm && !lightMode ? (
              <Link
                href={characterHref(playerRegion || 'us', playerRealm, playerName)}
                className="transition-colors hover:text-gold"
              >
                {playerName}
              </Link>
            ) : (
              playerName
            )}
          </h1>
        </div>
        <div className="shrink-0 tabular-nums md:text-right">
          <p className="text-3xl font-semibold text-white sm:text-4xl">
            {Math.round(dps).toLocaleString()} DPS
          </p>
          {children}
        </div>
      </div>
      {hasMetadata && (
        <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-4 text-sm">
          {avgIlevel != null && (
            <MetaStat
              label="Item level"
              value={avgIlevel.toFixed(2)}
              note={
                avgIlevelGain != null && avgIlevelGain !== 0
                  ? `(${avgIlevelGain > 0 ? '+' : ''}${avgIlevelGain.toFixed(2)})`
                  : undefined
              }
              noteColor={
                avgIlevelGain != null && avgIlevelGain > 0
                  ? 'text-emerald-400'
                  : avgIlevelGain != null && avgIlevelGain < 0
                    ? 'text-red-400'
                    : undefined
              }
            />
          )}
          {dpsError != null && dpsError > 0 && (
            <MetaStat
              label="Margin of error"
              value={`± ${Math.round(dpsError).toLocaleString()} DPS`}
              note={dpsErrorPct != null ? `${dpsErrorPct}%` : undefined}
            />
          )}
          {fightLength != null && (
            <MetaStat label="Fight length" value={formatDuration(fightLength)} />
          )}
          {desiredTargets != null && desiredTargets > 0 && (
            <MetaStat
              label="Targets"
              value={desiredTargets === 1 ? '1 boss' : `${desiredTargets} bosses`}
            />
          )}
          {iterations != null && iterations > 0 && (
            <MetaStat
              label="Iterations"
              value={iterations.toLocaleString()}
              note={targetError != null && targetError > 0 ? 'Smart Sim' : undefined}
            />
          )}
          {elapsedTime != null && (
            <MetaStat
              label="Sim time"
              value={formatElapsed(elapsedTime)}
              title={
                stageTimings && stageTimings.length > 0
                  ? stageTimings.map((s) => `${s.name}: ${formatElapsed(s.elapsed)}`).join('\n')
                  : undefined
              }
            />
          )}
        </dl>
      )}
    </section>
  );
}

function MetaStat({
  label,
  value,
  note,
  noteColor,
  title,
}: {
  label: string;
  value: string;
  note?: string;
  noteColor?: string;
  title?: string;
}) {
  return (
    <div title={title}>
      <dt className="text-xs text-zinc-400">{label}</dt>
      <dd className="font-medium text-zinc-100 tabular-nums">
        {value}
        {note && (
          <span className={`ml-1 text-xs font-normal ${noteColor || 'text-zinc-300'}`}>{note}</span>
        )}
      </dd>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const min = Math.floor(seconds / 60);
  const sec = String(Math.round(seconds % 60)).padStart(2, '0');
  return `${min}:${sec}`;
}

function formatElapsed(seconds: number): string {
  if (seconds >= 60) {
    const min = Math.floor(seconds / 60);
    const sec = String(Math.round(seconds % 60)).padStart(2, '0');
    return `${min}:${sec}`;
  }
  return `${seconds.toFixed(1)}s`;
}

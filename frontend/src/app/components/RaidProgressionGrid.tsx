'use client';

import { useEffect, useState } from 'react';
import { getWarcraftLogsGuideUrl, normalizeEncounterName } from '../lib/warcraft-logs-guides';
import type { WarcraftLogsBossRanking, WarcraftLogsData } from '../lib/api';
import {
  getRaidTopProgress,
  RAID_DIFFICULTIES as DIFFICULTIES,
  type CharacterRaidBossProgress,
  type CharacterRaidProgression,
  type RaidDifficultyKey as DifficultyKey,
} from '../lib/character-panel-utils';
import { getInstanceImageSources, instanceImageStyle } from '../lib/instance-artwork';
import {
  RAID_DIFFICULTY_FILL,
  RAID_DIFFICULTY_LABELS,
  RAID_DIFFICULTY_TEXT,
} from './shared/raid-difficulty';

export type RaidViewMode = 'overall' | 'weekly';

type RaidParseMode = 'needed' | 'all' | 'custom';

type RaidParsePreferences = {
  mode: RaidParseMode;
  difficulties: DifficultyKey[];
};

const RAID_PARSE_PREFERENCES_STORAGE_KEY = 'whylowdps_raid_parse_preferences';
const DEFAULT_RAID_PARSE_PREFERENCES: RaidParsePreferences = {
  mode: 'needed',
  difficulties: [],
};
const RAID_DIFFICULTY_BADGE_CLASSES: Record<DifficultyKey, string> = {
  lfr: 'border-emerald-300/30 bg-emerald-400/10 text-emerald-200',
  normal: 'border-sky-300/30 bg-sky-400/10 text-sky-200',
  heroic: 'border-amber-300/30 bg-amber-400/10 text-amber-200',
  mythic: 'border-violet-300/30 bg-violet-400/10 text-violet-200',
};

function readRaidParsePreferences(): RaidParsePreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_RAID_PARSE_PREFERENCES };

  try {
    const raw = window.localStorage.getItem(RAID_PARSE_PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RAID_PARSE_PREFERENCES };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_RAID_PARSE_PREFERENCES };

    const record = parsed as { mode?: unknown; difficulties?: unknown };
    const storedDifficulties = Array.isArray(record.difficulties) ? record.difficulties : [];
    const difficulties = DIFFICULTIES.filter((difficulty) =>
      storedDifficulties.includes(difficulty)
    );
    if (record.mode === 'all') return { mode: 'all', difficulties: [] };
    if (record.mode === 'custom' && difficulties.length > 0) {
      return { mode: 'custom', difficulties };
    }
  } catch {
    // Ignore malformed or unavailable browser storage.
  }

  return { ...DEFAULT_RAID_PARSE_PREFERENCES };
}

function RaidArtwork({ raid }: { raid: CharacterRaidProgression }) {
  const sources = getInstanceImageSources({ id: raid.id ?? 0, name: raid.name });
  const [sourceIndex, setSourceIndex] = useState(0);
  const url = sources[sourceIndex];
  if (!url) return null;

  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      <img
        src={url}
        alt=""
        className="h-full w-full object-cover object-[50%_35%]"
        style={instanceImageStyle(url)}
        onError={() => setSourceIndex((index) => index + 1)}
      />
      <div className="from-surface via-surface/75 to-surface/60 absolute inset-0 bg-gradient-to-r" />
    </div>
  );
}

function RaidBanner({
  raid,
  isKilled,
}: {
  raid: CharacterRaidProgression;
  isKilled: (boss: CharacterRaidBossProgress, difficulty: DifficultyKey) => boolean;
}) {
  const total = raid.bosses.length;
  const killedOn = (difficulty: DifficultyKey) =>
    raid.bosses.filter((boss) => isKilled(boss, difficulty)).length;
  const top = [...DIFFICULTIES].reverse().find((difficulty) => killedOn(difficulty) > 0);

  return (
    <div className="bg-surface-2 relative isolate grid items-center gap-5 overflow-hidden rounded-lg px-5 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8">
      <RaidArtwork key={raid.key} raid={raid} />
      <div className="relative min-w-0">
        <h3 className="text-lg font-semibold text-white sm:text-xl">{raid.name}</h3>
        <p
          className={`text-2xl leading-tight font-bold tabular-nums sm:text-3xl ${top ? RAID_DIFFICULTY_TEXT[top] : 'text-zinc-300'}`}
        >
          {top ? `${killedOn(top)}/${total} ${RAID_DIFFICULTY_LABELS[top]}` : 'No kills'}
        </p>
      </div>
      <dl className="relative space-y-1.5">
        {DIFFICULTIES.map((difficulty) => {
          const killed = killedOn(difficulty);
          const tone = killed > 0 ? 'text-white' : 'text-zinc-300';
          return (
            <div
              key={difficulty}
              className="grid grid-cols-[5.25rem_minmax(0,1fr)_2.25rem] items-center gap-3 text-xs"
            >
              <dt className={tone}>{RAID_DIFFICULTY_LABELS[difficulty]}</dt>
              <dd className="contents">
                <span className="flex gap-[3px]" aria-hidden="true">
                  {raid.bosses.map((boss) => (
                    <span
                      key={boss.key}
                      title={boss.name}
                      className={`h-2.5 flex-1 rounded-[2px] ${
                        isKilled(boss, difficulty)
                          ? RAID_DIFFICULTY_FILL[difficulty]
                          : 'bg-white/20'
                      }`}
                    />
                  ))}
                </span>
                <span className={`text-right font-semibold tabular-nums ${tone}`}>
                  {killed}/{total}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** What each raid has left on the hardest difficulty the character has started. */
export function describeNextBosses(raids: CharacterRaidProgression[]): string[] {
  const names = new Intl.ListFormat('en', { type: 'conjunction' });
  return raids.flatMap((raid) => {
    const top = getRaidTopProgress(raid.bosses);
    if (!top) return [];
    const label = RAID_DIFFICULTY_LABELS[top.difficulty];
    const left = raid.bosses.filter((boss) => boss.byDifficulty[top.difficulty].kills === 0);
    if (left.length > 0) {
      const shown = left.slice(0, 3).map((boss) => boss.name);
      if (left.length > shown.length) shown.push(`${left.length - shown.length} more`);
      return [
        `${left.length} ${label} ${left.length === 1 ? 'boss' : 'bosses'} left in ${raid.name}: ${names.format(shown)}.`,
      ];
    }
    const next = DIFFICULTIES[DIFFICULTIES.indexOf(top.difficulty) + 1];
    return next
      ? [`${raid.name} is cleared on ${label}. ${RAID_DIFFICULTY_LABELS[next]} is next.`]
      : [];
  });
}

export default function RaidProgressionGrid({
  raids,
  viewMode = 'overall',
  weekStart = 0,
  warcraftLogs,
}: {
  raids: CharacterRaidProgression[];
  /** `weekly` only counts kills since the last weekly reset. */
  viewMode?: RaidViewMode;
  weekStart?: number;
  warcraftLogs?: WarcraftLogsData | null;
}) {
  const [parsePreferences, setParsePreferences] = useState<RaidParsePreferences>(
    DEFAULT_RAID_PARSE_PREFERENCES
  );
  const [parsePreferencesLoaded, setParsePreferencesLoaded] = useState(false);

  useEffect(() => {
    setParsePreferences(readRaidParsePreferences());
    setParsePreferencesLoaded(true);
  }, []);

  useEffect(() => {
    if (!parsePreferencesLoaded) return;
    try {
      window.localStorage.setItem(
        RAID_PARSE_PREFERENCES_STORAGE_KEY,
        JSON.stringify(parsePreferences)
      );
    } catch {
      // Ignore unavailable browser storage.
    }
  }, [parsePreferences, parsePreferencesLoaded]);

  const raidsWithBosses = raids.filter((raid) => raid.bosses.length > 0);
  if (raidsWithBosses.length === 0) {
    return <p className="text-sm text-zinc-300">No boss kills recorded for these raids.</p>;
  }

  const isKilled = (boss: CharacterRaidBossProgress, difficulty: DifficultyKey) =>
    viewMode === 'overall'
      ? boss.byDifficulty[difficulty].kills > 0
      : boss.byDifficulty[difficulty].lastKillTs >= weekStart;
  const hasWarcraftLogs = (warcraftLogs?.boss_rankings.length ?? 0) > 0;
  const parseFilterButtonClass = (active: boolean) =>
    `rounded px-2 py-1 text-2xs font-semibold transition-colors ${
      active ? 'bg-gold/20 text-gold' : 'text-zinc-300 hover:bg-white/10'
    }`;

  return (
    <div className="space-y-8">
      {hasWarcraftLogs ? (
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Warcraft Logs parse difficulty filter"
        >
          <span className="pr-1.5 text-xs font-medium text-zinc-400">Parses</span>
          <button
            type="button"
            aria-pressed={parsePreferences.mode === 'needed'}
            title="Show parses for difficulties where this character has killed the boss"
            onClick={() => setParsePreferences({ mode: 'needed', difficulties: [] })}
            className={parseFilterButtonClass(parsePreferences.mode === 'needed')}
          >
            Needed difficulties
          </button>
          <button
            type="button"
            aria-pressed={parsePreferences.mode === 'all'}
            title="Show parses for every available raid difficulty"
            onClick={() => setParsePreferences({ mode: 'all', difficulties: [] })}
            className={parseFilterButtonClass(parsePreferences.mode === 'all')}
          >
            All difficulties
          </button>
          {DIFFICULTIES.map((difficulty) => (
            <button
              key={difficulty}
              type="button"
              aria-pressed={
                parsePreferences.mode === 'custom' &&
                parsePreferences.difficulties.includes(difficulty)
              }
              title={`Show ${RAID_DIFFICULTY_LABELS[difficulty]} parses`}
              onClick={() =>
                setParsePreferences((previous) => {
                  const selected =
                    previous.mode === 'custom' ? previous.difficulties : ([] as DifficultyKey[]);
                  if (selected.includes(difficulty)) {
                    if (selected.length === 1) return previous;
                    return {
                      mode: 'custom',
                      difficulties: selected.filter((item) => item !== difficulty),
                    };
                  }
                  return {
                    mode: 'custom',
                    difficulties: [...selected, difficulty],
                  };
                })
              }
              className={parseFilterButtonClass(
                parsePreferences.mode === 'custom' &&
                  parsePreferences.difficulties.includes(difficulty)
              )}
            >
              {RAID_DIFFICULTY_LABELS[difficulty]}
            </button>
          ))}
        </div>
      ) : null}
      {raidsWithBosses.map((raid) => (
        <section key={raid.key} aria-label={raid.name}>
          <RaidBanner raid={raid} isKilled={isKilled} />
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs text-zinc-400">
              <tr>
                <th scope="col" className="w-1/2 pb-2 font-medium">
                  Boss
                </th>
                <th scope="col" colSpan={2} className="pb-2 font-medium">
                  {viewMode === 'weekly' ? 'Best kill this week' : 'Best kill'}
                </th>
                <th scope="col" className="w-14 pb-2 text-right font-medium">
                  Kills
                </th>
              </tr>
            </thead>
            <tbody>
              {raid.bosses.map((boss) => {
                const killedDifficulties = DIFFICULTIES.filter((diff) => isKilled(boss, diff));
                const best = killedDifficulties.at(-1);
                const kills =
                  viewMode === 'weekly'
                    ? killedDifficulties.length
                    : DIFFICULTIES.reduce((sum, diff) => sum + boss.byDifficulty[diff].kills, 0);
                const guideUrl = getWarcraftLogsGuideUrl(boss.name);
                const requestedParseDifficulties =
                  parsePreferences.mode === 'all'
                    ? DIFFICULTIES
                    : parsePreferences.mode === 'custom'
                      ? parsePreferences.difficulties
                      : DIFFICULTIES.filter((diff) => boss.byDifficulty[diff].kills > 0);
                const visibleWarcraftLogsRankings = findWarcraftLogsBossRanking(
                  boss.name,
                  warcraftLogs?.boss_rankings ?? []
                ).filter(
                  (ranking) =>
                    ranking.difficulty !== null &&
                    ranking.difficulty !== undefined &&
                    requestedParseDifficulties.includes(ranking.difficulty)
                );
                return (
                  <tr
                    key={boss.key}
                    className="border-border border-t align-middle hover:bg-white/[0.03]"
                  >
                    <th scope="row" className="py-2.5 pr-3 font-medium text-white">
                      {boss.name}
                      {guideUrl ? (
                        <a
                          href={guideUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gold ml-2 text-xs font-semibold hover:underline"
                          aria-label={`Warcraft Logs guide for ${boss.name}`}
                        >
                          Guide
                        </a>
                      ) : null}
                      {visibleWarcraftLogsRankings.map((ranking, index) => (
                        <WarcraftLogsBossParse
                          key={`${boss.key}-${ranking.difficulty ?? 'unknown'}-${index}`}
                          ranking={ranking}
                        />
                      ))}
                    </th>
                    <td className="hidden w-[8.5rem] py-2.5 sm:table-cell">
                      <span className="flex gap-1">
                        {DIFFICULTIES.map((diff) => {
                          const killed = killedDifficulties.includes(diff);
                          return (
                            <span
                              key={diff}
                              title={`${RAID_DIFFICULTY_LABELS[diff]}: ${killed ? 'killed' : 'not killed'}`}
                              className={`h-2.5 w-7 rounded-[2px] ${killed ? RAID_DIFFICULTY_FILL[diff] : 'bg-white/10'}`}
                            />
                          );
                        })}
                      </span>
                    </td>
                    <td
                      className={`w-28 py-2.5 font-semibold ${best ? RAID_DIFFICULTY_TEXT[best] : 'text-zinc-400'}`}
                    >
                      {best ? RAID_DIFFICULTY_LABELS[best] : 'None'}
                    </td>
                    <td className="py-2.5 text-right text-zinc-300 tabular-nums">{kills}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function findWarcraftLogsBossRanking(
  bossName: string,
  rankings: WarcraftLogsBossRanking[]
): WarcraftLogsBossRanking[] {
  const normalizedBossName = normalizeEncounterName(bossName);
  const directMatches = rankings.filter(
    (ranking) => normalizeEncounterName(ranking.encounter_name) === normalizedBossName
  );
  if (directMatches.length > 0) return directMatches;

  const guideUrl = getWarcraftLogsGuideUrl(bossName);
  if (!guideUrl) return [];
  const guideMatches = rankings.filter(
    (ranking) => getWarcraftLogsGuideUrl(ranking.encounter_name) === guideUrl
  );
  return guideMatches;
}

function WarcraftLogsBossParse({ ranking }: { ranking: WarcraftLogsBossRanking }) {
  const hasPercentiles = ranking.rank_percent !== null || ranking.median_percent !== null;
  const metric = ranking.metric?.trim().toUpperCase();
  const amount = ranking.best_amount === null ? null : formatParseAmount(ranking.best_amount);
  const difficultyLabel = ranking.difficulty
    ? RAID_DIFFICULTY_LABELS[ranking.difficulty]
    : 'Highest';
  const difficultyBadgeClass = ranking.difficulty
    ? RAID_DIFFICULTY_BADGE_CLASSES[ranking.difficulty]
    : 'border-white/15 bg-white/[0.04] text-zinc-300';

  return (
    <p
      className="text-2xs mt-1 flex flex-wrap items-center gap-1.5 text-zinc-300"
      aria-label={`Warcraft Logs ${difficultyLabel} parses for ${ranking.encounter_name}`}
    >
      <span className="text-2xs rounded bg-sky-400/15 px-1.5 py-0.5 font-bold tracking-wide text-sky-200">
        WCL
      </span>
      <span
        className={`text-2xs rounded border px-1.5 py-0.5 font-bold tracking-wide ${difficultyBadgeClass}`}
      >
        {difficultyLabel}
      </span>
      {hasPercentiles ? (
        <>
          <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
            <span className="text-zinc-400">Best parse</span>{' '}
            <strong className="font-semibold text-amber-200">
              {formatParsePercent(ranking.rank_percent)}
            </strong>
          </span>
          <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
            <span className="text-zinc-400">Median parse</span>{' '}
            <strong className="font-semibold text-white">
              {formatParsePercent(ranking.median_percent)}
            </strong>
          </span>
        </>
      ) : (
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-zinc-400">
          No public parse
        </span>
      )}
      {ranking.total_kills !== null ? (
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
          <strong className="font-semibold text-zinc-200">
            {formatParseCount(ranking.total_kills)}
          </strong>{' '}
          <span className="text-zinc-400">public kills</span>
        </span>
      ) : null}
      {amount !== null ? (
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
          <span className="text-zinc-400">Best amount</span>{' '}
          <strong className="font-semibold text-zinc-200">{amount}</strong>{' '}
          <span className="text-zinc-400">{metric || 'amount'}</span>
        </span>
      ) : null}
      {ranking.spec ? (
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
          <span className="text-zinc-400">Spec</span>{' '}
          <strong className="font-semibold text-zinc-200">{ranking.spec}</strong>
        </span>
      ) : null}
    </p>
  );
}

function formatParsePercent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(1)}%`;
}

function formatParseCount(value: number): string {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)).toLocaleString() : '—';
}

function formatParseAmount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}m`;
  if (absolute >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(1);
}

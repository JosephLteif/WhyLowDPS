'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  API_URL,
  type DungeonSeasonData,
  type DungeonInfo,
  type GameContext,
  type MythicKeystoneDungeonDetail,
} from '../lib/api';
import { fetchRemembered, lastRemembered } from '../lib/remembered-json';
import type { Instance } from '../drop-finder/types';
import {
  getLastRuntimeWowSeasonContent,
  getRuntimeWowSeasonContent,
  getStaticWowSeasonContent,
  type RuntimeWowSeasonContent,
  wowExpansions,
  type WowExpansion,
  type WowInstance,
  type WowInstanceType,
  type WowSeasonContent,
} from '../lib/wow-season-content';
import { displaySeasonName } from '../lib/season-label';
import { AffixCard, type DisplayAffix, DungeonCard } from './shared';

type DungeonDataResponse = DungeonSeasonData & { error?: string };

const initialSeasonContent = getStaticWowSeasonContent().content;

const DUNGEONS_URL = `${API_URL}/api/dungeons`;
const INSTANCES_URL = `${API_URL}/api/instances`;
const CONTEXT_URL = `${API_URL}/api/game-context`;
const keystoneDetailUrl = (dungeonId: number) =>
  `${API_URL}/api/blizzard/mythic-keystone/dungeon/${dungeonId}?region=us`;

function toCatalogDungeons(content: WowSeasonContent): DungeonInfo[] {
  return content.dungeons.map((dungeon) => {
    const encounters = dungeon.encounters ?? [];
    return {
      id: dungeon.id,
      name: dungeon.name,
      description: undefined,
      zone: null,
      slug: dungeon.slug ?? null,
      short_name: null,
      wowhead_id: null,
      num_bosses: encounters.length || null,
      expansion: dungeon.expansionId,
      expansion_name: content.season.expansion?.name ?? null,
      map_id: null,
      challenge_mode_id: dungeon.mythicPlusDungeonId ?? null,
      minimum_level: null,
      keystone_timer_ms: null,
      keystone_upgrades: [],
      encounters: encounters.map((encounter) => encounter.name),
      blizzard_href: null,
      image_url: dungeon.imageUrl,
      linked_code: undefined,
      blizzard_api_data: null,
    };
  });
}

function toApiDungeonInfo(instance: Instance): DungeonInfo {
  const encounters = Array.isArray(instance.encounters) ? instance.encounters : [];
  return {
    id: instance.id,
    name: instance.name,
    description: undefined,
    zone: instance.zone ?? null,
    slug: null,
    short_name: null,
    wowhead_id: null,
    num_bosses: encounters.length || null,
    expansion: instance.expansion ?? null,
    expansion_name: null,
    map_id: null,
    challenge_mode_id: null,
    minimum_level: null,
    keystone_timer_ms: null,
    keystone_upgrades: [],
    encounters: encounters.map((encounter) => encounter.name),
    blizzard_href: null,
    image_url: instance.image_url,
    linked_code: undefined,
    blizzard_api_data: null,
  };
}

function synthesizeCurrentSeasonContent(
  existing: WowSeasonContent[],
  context: GameContext | null,
  instances: Instance[],
): WowSeasonContent[] {
  if (!context?.active_season?.name) return uniqueSeasonContent(existing);
  const active = context.active_season;

  const instanceById = new Map(instances.map((instance) => [instance.id, instance]));
  const expansion = wowExpansions.find((entry) =>
    normalized(active.name).includes(normalized(entry.name)),
  );
  const expansionId = expansion?.id ?? context.current_expansion?.number ?? 0;
  const fromPool = (poolKey: string, type: WowInstanceType): WowInstance[] => {
    const poolId = context.pools?.[poolKey];
    const pool = poolId == null ? undefined : instanceById.get(poolId);
    return (pool?.encounters ?? [])
      .map((entry) => instanceById.get(entry.id))
      .filter((instance): instance is Instance => Boolean(instance))
      .map((instance) => ({
        id: instance.id,
        name: instance.name,
        type,
        expansionId: instance.expansion ?? expansionId,
        slug: undefined,
        encounterIds: instance.encounters?.map((encounter) => encounter.id),
        encounters: instance.encounters?.map((encounter) => ({
          id: encounter.id,
          name: encounter.name,
          instanceId: instance.id,
        })),
        imageUrl: instance.image_url,
      }));
  };

  const current: WowSeasonContent = {
    season: {
      slug: active.short_name || `season-${active.id ?? 'current'}`,
      name: active.name || 'Current Season',
      expansionId,
      expansion,
      raidInstanceIds: fromPool('raids', 'raid').map((instance) => instance.id),
      mythicPlusDungeonIds: fromPool('mplus', 'dungeon').map((instance) => instance.id),
      raidInstances: fromPool('raids', 'raid'),
      mythicPlusDungeons: fromPool('mplus', 'dungeon'),
      source: { gameContext: true },
    },
    raids: fromPool('raids', 'raid'),
    dungeons: fromPool('mplus', 'dungeon'),
  };

  const normalizedName = normalized(current.season.name);
  return uniqueSeasonContent([
    current,
    ...existing.filter((entry) => normalized(entry.season.name) !== normalizedName),
  ]);
}

function buildSeasonContent(
  runtimeWow: RuntimeWowSeasonContent | undefined,
  context: GameContext | null,
  instances: Instance[],
): WowSeasonContent[] {
  if (!runtimeWow || runtimeWow.result.content.length === 0) return initialSeasonContent;
  return synthesizeCurrentSeasonContent(
    [...runtimeWow.result.content, ...initialSeasonContent],
    context,
    instances,
  );
}

function uniqueSeasonContent(content: WowSeasonContent[]): WowSeasonContent[] {
  const seen = new Set<string>();
  return content.filter((entry) => {
    const key = entry.season.slug || normalized(entry.season.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalized(value: string | undefined): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function DungeonsPageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading current dungeon data">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="h-10 w-80 max-w-full animate-pulse rounded bg-white/10" />
          <div className="mt-3 h-5 w-48 animate-pulse rounded bg-white/10" />
        </div>
        <div className="h-16 w-56 animate-pulse rounded-lg bg-white/10" />
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[1, 2].map((idx) => (
          <div key={idx} className="rounded-xl border border-white/15 bg-zinc-900/70 p-4">
            <div className="h-3 w-28 animate-pulse rounded bg-white/10" />
            <div className="mt-4 h-8 w-20 animate-pulse rounded bg-white/10" />
            <div className="mt-3 h-4 w-32 animate-pulse rounded bg-white/10" />
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="h-5 w-56 animate-pulse rounded bg-white/10" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
            <div key={idx} className="rounded-xl border border-white/15 bg-zinc-900/80 p-4">
              <div className="h-7 w-2/3 animate-pulse rounded bg-white/10" />
              <div className="mt-4 h-5 w-32 animate-pulse rounded bg-white/10" />
              <div className="mt-4 space-y-2">
                <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
                <div className="h-4 w-32 animate-pulse rounded bg-white/10" />
                <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function DungeonsPage() {
  // Start with what the last visit loaded, so the page does not start empty every time.
  const [data, setData] = useState<DungeonDataResponse | null>(
    () => lastRemembered<DungeonDataResponse>(DUNGEONS_URL) ?? null,
  );
  const [apiInstances, setApiInstances] = useState<Instance[]>(
    () => lastRemembered<Instance[]>(INSTANCES_URL) ?? [],
  );
  const [seasonContent, setSeasonContent] = useState<WowSeasonContent[]>(() =>
    buildSeasonContent(
      getLastRuntimeWowSeasonContent(),
      lastRemembered<GameContext>(CONTEXT_URL) ?? null,
      lastRemembered<Instance[]>(INSTANCES_URL) ?? [],
    ),
  );
  const [expansions, setExpansions] = useState<WowExpansion[]>(() => {
    const last = getLastRuntimeWowSeasonContent()?.expansions;
    return last?.length ? last : wowExpansions;
  });
  const [selectedExpansionId, setSelectedExpansionId] = useState<number | null>(null);
  const [selectedSeasonSlug, setSelectedSeasonSlug] = useState('');
  const [mplusDetailsById, setMplusDetailsById] = useState<
    Record<number, MythicKeystoneDungeonDetail>
  >({});
  const [loading, setLoading] = useState(() => !data || apiInstances.length === 0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const catalogRequest = Promise.all([
      getRuntimeWowSeasonContent(),
      fetchRemembered<Instance[]>(INSTANCES_URL).catch(() => []),
      fetchRemembered<GameContext>(CONTEXT_URL).catch(() => null),
    ])
      .then(([runtimeWow, instances, context]) => {
        // A failed refresh must not empty a page that already shows dungeons.
        if (cancelled || instances.length === 0) return;
        setApiInstances(instances);
        if (runtimeWow.expansions.length > 0) setExpansions(runtimeWow.expansions);
        setSeasonContent(buildSeasonContent(runtimeWow, context, instances));
      })
      .catch(() => {});

    const dungeonRequest = fetchRemembered<DungeonDataResponse>(DUNGEONS_URL)
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Failed to load dungeon data.');
      });

    // The dungeon list comes from the catalog, so showing the page earlier would make it jump.
    void Promise.all([catalogRequest, dungeonRequest]).then(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const currentSeasonSlug = useMemo(() => {
    const contextSeason = seasonContent.find(
      (content) => content.season.source?.gameContext === true,
    );
    if (contextSeason) return contextSeason.season.slug;
    const apiSeasonName = normalized(data?.season_name);
    const matchingContent = seasonContent.find(
      (content) => normalized(content.season.name) === apiSeasonName
    );
    return matchingContent?.season.slug ?? '';
  }, [data?.season_name, seasonContent]);

  const currentExpansionId = useMemo(() => {
    const apiSeasonName = normalized(data?.season_name);
    return (
      expansions.find((expansion) => apiSeasonName.includes(normalized(expansion.name)))?.id ?? null
    );
  }, [data?.season_name, expansions]);

  const effectiveSeasonSlug = selectedSeasonSlug || currentSeasonSlug;
  const selectedContent = seasonContent.find(
    (content) => content.season.slug === effectiveSeasonSlug
  );
  const isCurrentSeason = !selectedSeasonSlug || selectedSeasonSlug === currentSeasonSlug;

  useEffect(() => {
    if (selectedSeasonSlug) return;
    if (!currentSeasonSlug) {
      if (selectedExpansionId == null && currentExpansionId != null) {
        setSelectedExpansionId(currentExpansionId);
      }
      return;
    }
    const currentContent = seasonContent.find(
      (content) => content.season.slug === currentSeasonSlug
    );
    setSelectedSeasonSlug(currentSeasonSlug);
    setSelectedExpansionId(currentContent?.season.expansionId ?? null);
  }, [
    currentExpansionId,
    currentSeasonSlug,
    seasonContent,
    selectedExpansionId,
    selectedSeasonSlug,
  ]);

  const expansionOptions = useMemo(() => {
    const availableIds = new Set(seasonContent.map((content) => content.season.expansionId));
    return expansions
      .filter((expansion) => availableIds.has(expansion.id))
      .sort((left, right) => right.id - left.id);
  }, [expansions, seasonContent]);

  const seasonOptions = useMemo(
    () =>
      seasonContent
        .filter(
          (content) =>
            selectedExpansionId == null || content.season.expansionId === selectedExpansionId
        )
        .sort((left, right) => {
          const leftIsCurrent = left.season.slug === currentSeasonSlug;
          const rightIsCurrent = right.season.slug === currentSeasonSlug;
          if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1;
          return (right.season.startDate || '').localeCompare(left.season.startDate || '');
        }),
    [currentSeasonSlug, seasonContent, selectedExpansionId]
  );

  const currentDungeons = useMemo(() => {
    if (data?.rotation_dungeons && data.rotation_dungeons.length > 0) {
      return data.rotation_dungeons;
    }

    // Some Blizzard season payloads expose periods but omit the legacy dungeons
    // array; use the authoritative active Mythic+ pool instead of the full catalog.
    const pool = apiInstances.find((instance) => instance.id === -1);
    if (!pool) return [];
    const instancesById = new Map(apiInstances.map((instance) => [instance.id, instance]));
    const poolDungeons = Array.isArray(pool.encounters) ? pool.encounters : [];
    return poolDungeons
      .map((encounter) => instancesById.get(encounter.id))
      .filter((instance): instance is Instance => Boolean(instance))
      .map(toApiDungeonInfo);
  }, [apiInstances, data?.rotation_dungeons]);

  useEffect(() => {
    let cancelled = false;
    const dungeons = isCurrentSeason ? currentDungeons : [];
    if (dungeons.length === 0) {
      setMplusDetailsById({});
      return () => {
        cancelled = true;
      };
    }

    Promise.all(
      dungeons.map((dungeon) =>
        fetchRemembered<MythicKeystoneDungeonDetail>(keystoneDetailUrl(dungeon.id))
          .then((detail) => [dungeon.id, detail] as const)
          .catch(() => null)
      )
    ).then((details) => {
      if (cancelled) return;
      const byId: Record<number, MythicKeystoneDungeonDetail> = {};
      for (const entry of details) {
        if (entry) byId[entry[0]] = entry[1];
      }
      setMplusDetailsById(byId);
    });

    return () => {
      cancelled = true;
    };
  }, [currentDungeons, isCurrentSeason]);

  if (loading) return <DungeonsPageSkeleton />;

  if (!data) {
    return (
      <div className="mx-auto max-w-lg py-20 text-center">
        <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10 text-red-500">
          <AlertTriangle className="h-8 w-8" strokeWidth={2} />
        </div>
        <h2 className="mb-2 text-xl font-bold text-zinc-200">Failed to Load Current Dungeons</h2>
        <p className="mb-6 text-zinc-400">{error || 'The Blizzard dungeon data is unavailable.'}</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-black"
        >
          Retry
        </button>
      </div>
    );
  }

  const displayedAffixes: DisplayAffix[] = isCurrentSeason ? (data.current_affixes ?? []) : [];
  const displayedDungeons = isCurrentSeason
    ? currentDungeons
    : selectedContent
      ? toCatalogDungeons(selectedContent)
      : [];
  const selectedSeasonName = isCurrentSeason
    ? displaySeasonName(data.season_name)
    : selectedContent?.season.name || 'Selected Season';

  const handleExpansionChange = (value: string) => {
    const expansionId = Number(value);
    const nextSeasons = seasonContent
      .filter((content) => content.season.expansionId === expansionId)
      .sort((left, right) =>
        (right.season.startDate || '').localeCompare(left.season.startDate || '')
      );
    setSelectedExpansionId(Number.isFinite(expansionId) ? expansionId : null);
    setSelectedSeasonSlug(nextSeasons[0]?.season.slug || '');
  };

  const handleSeasonChange = (value: string) => {
    const content = seasonContent.find((entry) => entry.season.slug === value);
    setSelectedSeasonSlug(value);
    setSelectedExpansionId(content?.season.expansionId ?? null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="page-title">
            Mythic+ Dungeons
          </h1>
          <p className="mt-1 text-sm text-zinc-400">{selectedSeasonName}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="flex flex-col gap-1 text-2xs font-semibold text-zinc-400">
            Expansion
            <select
              value={selectedExpansionId ?? currentExpansionId ?? ''}
              onChange={(event) => handleExpansionChange(event.currentTarget.value)}
              className="input-field w-full sm:w-auto sm:min-w-48"
            >
              {expansionOptions.map((expansion) => (
                <option key={expansion.id} value={expansion.id}>
                  {expansion.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-2xs font-semibold text-zinc-400">
            Season
            <select
              value={effectiveSeasonSlug}
              onChange={(event) => handleSeasonChange(event.currentTarget.value)}
              className="input-field w-full sm:w-auto sm:min-w-56"
            >
              {seasonOptions.map((content) => (
                <option key={content.season.slug} value={content.season.slug}>
                  {content.season.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {isCurrentSeason ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/15 bg-zinc-900/70 p-4">
            <p className="text-xs font-semibold text-zinc-400">
              Dungeons in rotation
            </p>
            <p className="mt-2 text-2xl font-bold text-white">{currentDungeons.length}</p>
            <p className="text-sm font-medium text-zinc-300">Current season</p>
          </div>
          <div className="rounded-xl border border-white/15 bg-zinc-900/70 p-4">
            <p className="text-xs font-semibold text-zinc-400">
              Current affixes
            </p>
            <p className="mt-2 text-2xl font-bold text-white">{displayedAffixes.length}</p>
            <p className="text-sm font-medium text-zinc-300">This week</p>
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-white/15 bg-zinc-900/70 p-4">
          <p className="text-xs font-semibold text-zinc-400">
            Dungeons in season
          </p>
          <p className="mt-2 text-2xl font-bold text-white">{displayedDungeons.length}</p>
          <p className="text-sm font-medium text-zinc-300">
            Current affixes, timers, and scores are shown only for the active season. Historical
            encounters are included when available.
          </p>
        </section>
      )}

      {data.error && isCurrentSeason ? (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {data.error}
        </div>
      ) : null}

      {displayedAffixes.length > 0 ? (
        <section className="space-y-3">
          <h2 className="section-title">
            Current season affixes
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {displayedAffixes.map((affix) => (
              <AffixCard key={affix.id} affix={affix} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="section-title">
          {isCurrentSeason ? 'Active dungeons' : selectedSeasonName + ' dungeons'}
        </h2>
        {displayedDungeons.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {displayedDungeons.map((dungeon, index) => (
              <DungeonCard
                key={`${dungeon.id}-${dungeon.name}-${index}`}
                dungeon={dungeon}
                showDetails={isCurrentSeason || Boolean(dungeon.encounters?.length)}
                mplusDetail={
                  isCurrentSeason
                    ? (mplusDetailsById[dungeon.id] ??
                      lastRemembered<MythicKeystoneDungeonDetail>(keystoneDetailUrl(dungeon.id)))
                    : null
                }
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-6 text-center">
            <p className="text-sm text-zinc-400">
              {isCurrentSeason
                ? 'No active dungeons available from Blizzard.'
                : 'No dungeons are listed for this season.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

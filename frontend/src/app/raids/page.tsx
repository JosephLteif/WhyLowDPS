'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import InstanceImage from '../components/shared/InstanceImage';
import { API_URL, type GameContext } from '../lib/api';
import { fetchRemembered, lastRemembered } from '../lib/remembered-json';
import {
  getLastRuntimeWowSeasonContent,
  getRuntimeWowSeasonContent,
  type RuntimeWowSeasonContent,
  wowExpansions,
  type WowInstance,
} from '../lib/wow-season-content';
import { getCurrentRaidInstances, getRaidCatalog } from '../lib/raid-catalog';
import { pluralize } from '../lib/result-summary';
import { getInstanceImageSources } from '../lib/instance-artwork';
import type { Instance } from '../drop-finder/types';

type RaidEncounter = {
  id: number;
  name: string;
};

function normalizeEncounter(raw: unknown): RaidEncounter | null {
  if (raw && typeof raw === 'object') {
    const value = raw as Record<string, unknown>;
    const name = typeof value.name === 'string' ? value.name.trim() : '';
    const id = Number(value.id);
    if (value.trash === true || id < 0) return null;
    if (name && Number.isFinite(id)) return { id, name };
  }

  if (typeof raw === 'string') {
    const id = Number(raw.match(/\bid=([^;}\s]+)/)?.[1]);
    const name = raw.match(/\bname=(.*?)(?:; [A-Za-z_][A-Za-z0-9_]*=|}$)/)?.[1]?.trim();
    if (name && Number.isFinite(id)) return { id, name };
  }

  return null;
}

function toApiRaid(instance: WowInstance): Instance {
  return {
    id: instance.id,
    name: instance.name,
    type: 'raid',
    expansion: instance.expansionId,
    image_url: instance.imageUrl,
    encounters: (instance.encounters ?? []).map((encounter) => ({
      id: encounter.id,
      name: encounter.name,
    })),
  };
}

function RaidCard({ raid }: { raid: Instance }) {
  const encounters = (Array.isArray(raid.encounters) ? raid.encounters : [])
    .map(normalizeEncounter)
    .filter((encounter): encounter is RaidEncounter => Boolean(encounter));

  return (
    <article className="overflow-hidden rounded-xl border border-white/15 bg-zinc-900/80">
      <div className="h-40 overflow-hidden bg-zinc-800">
        <InstanceImage
          sources={getInstanceImageSources(raid)}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="p-4">
        <h2 className="text-xl font-bold text-zinc-100">{raid.name}</h2>
        <p className="mt-1 text-xs font-medium text-zinc-400">
          {pluralize(encounters.length, 'encounter')}
        </p>
        {encounters.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {encounters.map((encounter) => (
              <li
                key={`${raid.id}-${encounter.id}`}
                className="flex items-center gap-2 text-sm text-zinc-200"
              >
                <span>{encounter.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-zinc-400">No encounter details are available.</p>
        )}
      </div>
    </article>
  );
}

const INSTANCES_URL = `${API_URL}/api/instances`;
const CONTEXT_URL = `${API_URL}/api/game-context`;

interface RaidData {
  instances: Instance[];
  context: GameContext | null;
  runtimeWow: RuntimeWowSeasonContent;
}

/** What the last visit loaded, so the page does not start empty every time. */
function lastRaidData(): RaidData | null {
  const instances = lastRemembered<Instance[]>(INSTANCES_URL);
  const runtimeWow = getLastRuntimeWowSeasonContent();
  if (!instances?.length || !runtimeWow) return null;
  return { instances, runtimeWow, context: lastRemembered<GameContext>(CONTEXT_URL) ?? null };
}

function buildRaidCatalog({ instances, context, runtimeWow }: RaidData) {
  const expansions = runtimeWow.expansions.length > 0 ? runtimeWow.expansions : wowExpansions;
  const seasonName = context?.active_season?.name?.toLocaleLowerCase() ?? '';
  const currentContent = runtimeWow.result.content.find(
    (content) =>
      content.season.source?.gameContext === true ||
      seasonName.includes(content.season.name.toLocaleLowerCase())
  );
  const contextExpansionId = expansions.find((expansion) =>
    seasonName.includes(expansion.name.toLocaleLowerCase())
  )?.id;
  const activeExpansionId =
    contextExpansionId ??
    currentContent?.season.expansionId ??
    getCurrentRaidInstances(instances, context).find((raid) => raid.expansion != null)?.expansion;
  const apiRaids = getRaidCatalog(instances, context, activeExpansionId ?? null);
  const expansionName = currentContent?.season.expansion?.name?.toLocaleLowerCase();
  return {
    expansions,
    raids: apiRaids.length > 0 ? apiRaids : (currentContent?.raids.map(toApiRaid) ?? []),
    currentExpansionId:
      expansions.find((expansion) => expansionName?.includes(expansion.name.toLocaleLowerCase()))
        ?.id ??
      activeExpansionId ??
      null,
  };
}

const EMPTY_CATALOG = { expansions: wowExpansions, raids: [], currentExpansionId: null };

export default function RaidsPage() {
  const [data, setData] = useState<RaidData | null>(lastRaidData);
  const [selectedExpansionId, setSelectedExpansionId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchRemembered<Instance[]>(INSTANCES_URL).catch(() => []),
      fetchRemembered<GameContext>(CONTEXT_URL).catch(() => null),
      getRuntimeWowSeasonContent(),
    ])
      .then(([instances, context, runtimeWow]) => {
        if (cancelled) return;
        // A failed refresh must not empty a page that already shows raids.
        setData((current) =>
          current && instances.length === 0 ? current : { instances, context, runtimeWow }
        );
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load raids.');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const { raids, expansions, currentExpansionId } = useMemo<ReturnType<typeof buildRaidCatalog>>(
    () => (data ? buildRaidCatalog(data) : EMPTY_CATALOG),
    [data]
  );
  const expansionIds = useMemo(
    () =>
      [
        ...new Set(raids.map((raid) => raid.expansion).filter((id): id is number => id != null)),
      ].sort((left, right) => right - left),
    [raids]
  );
  const effectiveExpansionId = selectedExpansionId ?? currentExpansionId ?? expansionIds[0] ?? null;
  const visibleRaids = raids.filter(
    (raid) => effectiveExpansionId == null || raid.expansion === effectiveExpansionId
  );
  const expansionNames = new Map(expansions.map((expansion) => [expansion.id, expansion.name]));

  if (!data && !error) {
    return <div className="h-64 animate-pulse rounded-xl border border-white/10 bg-white/5" />;
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-lg py-20 text-center">
        <AlertTriangle className="mx-auto mb-4 h-8 w-8 text-red-400" />
        <h1 className="text-xl font-bold text-zinc-100">Failed to load raids</h1>
        <p className="mt-2 text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="bg-gold mt-6 rounded-lg px-4 py-2 text-sm font-semibold text-black"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Raids</h1>
          <p className="mt-1 text-sm text-zinc-400">Blizzard raid names, artwork, and encounters</p>
        </div>
        <label className="text-2xs flex flex-col gap-1 font-semibold text-zinc-400">
          Expansion
          <select
            value={effectiveExpansionId ?? ''}
            onChange={(event) => setSelectedExpansionId(Number(event.currentTarget.value) || null)}
            className="input-field w-full sm:w-auto sm:min-w-56"
          >
            {expansionIds.length === 0 ? <option value="">No expansions available</option> : null}
            {expansionIds.map((id) => (
              <option key={id} value={id}>
                {expansionNames.get(id) ?? `Expansion ${id}`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-4 text-sm text-zinc-400">
        {pluralize(visibleRaids.length, 'raid')} available from Blizzard data.
      </div>

      {visibleRaids.length > 0 ? (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleRaids.map((raid) => (
            <RaidCard key={raid.id} raid={raid} />
          ))}
        </section>
      ) : (
        <div className="rounded-xl border border-white/10 bg-zinc-900/50 p-10 text-center text-zinc-400">
          No raids are available for this expansion.
        </div>
      )}
    </div>
  );
}

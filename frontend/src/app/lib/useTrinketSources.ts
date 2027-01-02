import { useEffect, useState } from 'react';
import type { DropItem, Instance } from '../drop-finder/types';
import { API_URL, fetchJsonCached } from './api';
import { classKeyFromLabel } from './class-label';
import { dropSourceKind } from './drop-source-kinds';
import type { SourceNavigationItem } from './source-navigation';

const SOURCE_TYPES = ['raid', 'dungeon', 'expansion-dungeon', 'profession'] as const;

/** Delves, Prey and PvP have source types per season or currency, such as "delve-mid2". */
export function seasonalSourceTypes(
  instances: Instance[],
  currentPools: number[]
): { type: string; isCurrent: boolean }[] {
  const types = new Map<string, boolean>();
  for (const { id, type } of instances) {
    if (!['delve', 'prey', 'pvp'].includes(dropSourceKind(type))) continue;
    // Without season data every pool counts as current.
    const isCurrent = currentPools.length === 0 || currentPools.includes(Number(id));
    types.set(type, isCurrent || types.get(type) === true);
  }
  return [...types].map(([type, isCurrent]) => ({ type, isCurrent }));
}

export interface TrinketSources {
  sources: Record<number, SourceNavigationItem>;
  instances: Instance[];
}

type TrinketDrop = Pick<DropItem, 'item_id'> & SourceNavigationItem & { current_season?: boolean };

const NO_SOURCES: TrinketSources = { sources: {}, instances: [] };

/** An item can drop in an old raid and in a current dungeon. The current one is the useful answer. */
export function indexTrinketSources(drops: TrinketDrop[]): Record<number, SourceNavigationItem> {
  const sources: Record<number, SourceNavigationItem> = {};
  const fromCurrentSeason = new Set<number>();
  for (const drop of drops) {
    if (!drop.item_id || !(drop.instance_name || drop.encounter)) continue;
    const isCurrent = drop.current_season === true;
    if (sources[drop.item_id] && (!isCurrent || fromCurrentSeason.has(drop.item_id))) continue;
    if (isCurrent) fromCurrentSeason.add(drop.item_id);
    sources[drop.item_id] = {
      source_type: drop.source_type,
      instance_id: drop.instance_id,
      instance_name: drop.instance_name,
      encounter: drop.encounter,
    };
  }
  return sources;
}

/**
 * Where each trinket drops. Trinket sims do not store it, so this reads the drop lists.
 * It stays empty while they load, or when they cannot be loaded.
 */
export function useTrinketSources(playerClass: string | undefined, enabled: boolean) {
  const [data, setData] = useState<TrinketSources>(NO_SOURCES);
  const className = classKeyFromLabel(playerClass);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const query = className ? `?class_name=${encodeURIComponent(className)}` : '';
    const loadDrops = (type: string) =>
      fetchJsonCached<Record<string, TrinketDrop[]>>(
        `${API_URL}/api/instances/type/${type}/drops${query}`
      )
        .then((slots) => (Array.isArray(slots?.Trinket) ? slots.Trinket : []))
        .catch(() => []);

    const loadInstances = fetchJsonCached<Instance[]>(`${API_URL}/api/instances`)
      .then((instances) => (Array.isArray(instances) ? instances : []))
      .catch((): Instance[] => []);
    const loadPools = fetchJsonCached<{ pools?: Record<string, number> }>(
      `${API_URL}/api/game-context`
    )
      .then((context) => Object.values(context?.pools ?? {}))
      .catch((): number[] => []);

    const load = async () => {
      const regular = Promise.all(SOURCE_TYPES.map(loadDrops));
      const [instances, pools] = await Promise.all([loadInstances, loadPools]);
      const seasonal = await Promise.all(
        seasonalSourceTypes(instances, pools).map(async ({ type, isCurrent }) => {
          const drops = await loadDrops(type);
          // The feed marks the drops of past seasons as current too.
          return isCurrent ? drops : drops.map((drop) => ({ ...drop, current_season: false }));
        })
      );
      const drops = [...(await regular), ...seasonal].flat();
      if (!cancelled) setData({ instances, sources: indexTrinketSources(drops) });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [className, enabled]);

  return data;
}

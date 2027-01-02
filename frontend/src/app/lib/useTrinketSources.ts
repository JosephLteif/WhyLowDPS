import { useEffect, useMemo, useState } from 'react';
import type { DropItem, Instance } from '../drop-finder/types';
import { API_URL, fetchJsonCached } from './api';
import { CLASS_COLORS } from './types';
import type { SourceNavigationItem } from './source-navigation';

const SOURCE_TYPES = ['raid', 'dungeon', 'expansion-dungeon'] as const;

export interface TrinketSources {
  sources: Record<number, SourceNavigationItem>;
  instances: Instance[];
}

type TrinketDrop = Pick<DropItem, 'item_id'> & SourceNavigationItem & { current_season?: boolean };

const NO_SOURCES: TrinketSources = { sources: {}, instances: [] };

/** "Windwalker Monk" and "death_knight" both name a class the drop lists know. */
function classNameFromLabel(label: string): string {
  const normalized = label
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return (
    Object.keys(CLASS_COLORS)
      .sort((a, b) => b.length - a.length)
      .find((name) => normalized === name || normalized.endsWith(`_${name}`)) || ''
  );
}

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
  const className = useMemo(() => classNameFromLabel(playerClass || ''), [playerClass]);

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

    void Promise.all([
      fetchJsonCached<Instance[]>(`${API_URL}/api/instances`).catch(() => []),
      ...SOURCE_TYPES.map(loadDrops),
    ]).then(([instances, ...drops]) => {
      if (cancelled) return;
      setData({
        instances: Array.isArray(instances) ? (instances as Instance[]) : [],
        sources: indexTrinketSources((drops as TrinketDrop[][]).flat()),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [className, enabled]);

  return data;
}

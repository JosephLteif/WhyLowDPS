import { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL, fetchJson, getGameContext, type GameContext } from '../../lib/api';
import type { SeasonConfigResponse } from '../../lib/types';
import { getCurrentRaidInstances } from '../../lib/raid-catalog';

export interface ExternalItem {
  item_id: number;
  name: string;
  icon: string;
  quality: number;
  ilevel: number;
  expansion?: number;
  inventory_type: number;
  encounter: string;
  instance_name: string;
  instance_id?: number;
  source_type?: string;
  is_catalyst?: boolean;
  can_catalyst?: boolean;
  off_spec?: boolean;
  season_id?: number;
  difficulty_info?: Record<string, any>;
  dungeon_info?: Record<string, any>;
  bonus_lists?: number[];
  crafted_base_bonus_ids?: number[];
  crafted_levels?: number[];
  socket_count?: number;
  hasSockets?: boolean;
  stats?: Array<{ id: number; alloc?: number }>;
  missive_count?: number;
  embellishment_options?: EmbellishmentOption[];
}

export interface EmbellishmentOption {
  id: number;
  item_id: number;
  name: string;
  icon: string;
  quality: number;
  bonus_ids: number[];
  item_limit_category?: number;
  item_limit_quantity?: number;
}

export interface MissiveOption {
  token: string;
  label: string;
  bonus_ids?: number[];
  item_id?: number;
  icon?: string;
  quality?: number;
  stat_count?: number;
}

/** What adding an item changed, so that it can be undone. */
export interface AddedItemRecord {
  created: Array<{ slot: string; uid: string }>;
  selected: Array<{ slot: string; uid: string }>;
  simcString: string;
  copies: number;
  /** Two for a weapon that fits in both hands, otherwise one. */
  maxCopies: number;
}

export type AddItemCategory =
  | 'raid'
  | 'dungeon'
  | 'tier'
  | 'crafted'
  | 'delves'
  | 'pvp'
  | 'world_bosses';

type DropMap = Record<string, ExternalItem[]>;

const NO_DROPS: DropMap = {};

/** Keeps the old object when a refresh brings the same data, so nothing is drawn again. */
function keepIfSame<T>(previous: T, next: T): T {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}

function normalizeUpgradeTracks(input: any): Record<string, any[]> {
  if (!input) return {};

  // New API shape: flat array [{ name, level, max, itemLevel, bonus_id, quality }]
  if (Array.isArray(input)) {
    const grouped: Record<string, any[]> = {};
    for (const row of input) {
      const name = typeof row?.name === 'string' ? row.name : '';
      if (!name) continue;
      if (!grouped[name]) grouped[name] = [];
      grouped[name].push({
        level: Number(row.level || 0),
        max: Number(row.max || 0),
        ilvl: Number(row.itemLevel || row.ilevel || 0),
        bonus_id: Number(row.bonus_id || 0),
        quality: Number(row.quality || 0),
      });
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => a.level - b.level);
    }
    return grouped;
  }

  // Legacy API shape: { [trackName]: [{ level, ilvl, bonus_id, ... }] }
  if (typeof input === 'object') {
    return input as Record<string, any[]>;
  }

  return {};
}

export function useAddItemState(
  isOpen: boolean,
  className: string | null | undefined,
  spec: string | null | undefined,
  preferredSlot: string | null | undefined
) {
  const [instances, setInstances] = useState<any[]>([]);
  const [selectedInstance, setSelectedInstance] = useState<number>(0);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  /** Every list loaded so far, so that it is there at once the next time it is needed. */
  const [dropsByUrl, setDropsByUrl] = useState<Record<string, DropMap>>({});
  const [globalSearch, setGlobalSearch] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [seasonConfig, setSeasonConfig] = useState<SeasonConfigResponse | null>(null);
  const [gameContext, setGameContext] = useState<GameContext | null>(null);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('heroic');
  const [filterSlot, setFilterSlot] = useState<string | null>(null);
  const [category, setCategory] = useState<AddItemCategory>('raid');
  const [upgradeTracks, setUpgradeTracks] = useState<Record<string, any>>({});
  const [itemTiers, setItemTiers] = useState<Record<number, number>>({});
  const [groupBy, setGroupBy] = useState<'slot' | 'boss'>('slot');
  const [missives, setMissives] = useState<MissiveOption[]>([]);
  const [itemMissives, setItemMissives] = useState<Record<number, string[]>>({});
  const [itemEmbellishments, setItemEmbellishments] = useState<
    Record<number, EmbellishmentOption | null>
  >({});

  // The tab and source stay as they were: adding an item closes the browser, and the next item is
  // often in the same place.
  useEffect(() => {
    if (isOpen) {
      setFilterSlot(preferredSlot || null);
      setGlobalSearch('');
      setLocalSearch('');
      setItemTiers({});
      setItemMissives({});
      setItemEmbellishments({});
    }
  }, [isOpen, preferredSlot]);

  // Loaded before the browser is opened, then refreshed on every opening.
  const sourcesRequested = useRef(false);
  useEffect(() => {
    if (!isOpen && sourcesRequested.current) return;
    sourcesRequested.current = true;
    const loadSources = async () => {
      try {
        const [instData, seasonData, tracksData, missiveData, contextData] = await Promise.all([
          fetchJson<any[]>(`${API_URL}/api/instances`),
          fetchJson<any>(`${API_URL}/api/season-config`),
          fetchJson<any>(`${API_URL}/api/upgrade-tracks`),
          fetchJson<any[]>(`${API_URL}/api/data/missives`),
          getGameContext().catch(() => null),
        ]);
        setInstances((current) => keepIfSame(current, instData));
        setSeasonConfig((current) => keepIfSame(current, seasonData));
        setUpgradeTracks((current) => keepIfSame(current, normalizeUpgradeTracks(tracksData)));
        setMissives((current) => keepIfSame(current, missiveData));
        setGameContext((current) => (contextData ? keepIfSame(current, contextData) : current));

        const firstRaid = getCurrentRaidInstances(instData, contextData).find(
          (raid) => !raid.name.toLowerCase().includes('world boss')
        );
        setSelectedInstance((current) => current || (firstRaid?.id ?? instData[0]?.id ?? 0));
      } catch (e) {
        console.error('Failed to fetch initial data', e);
      } finally {
        setSourcesLoaded(true);
      }
    };
    loadSources();
  }, [isOpen]);

  const dropsUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (className) params.set('class_name', className);
    if (spec) params.set('spec', spec);
    const query = params.toString();
    const poolUrl = (poolIds: Array<number | undefined>) => {
      const ids = poolIds.filter((id): id is number => Number.isFinite(id));
      if (ids.length === 0) return null;
      return `${API_URL}/api/instances/drops?ids=${encodeURIComponent(ids.join(','))}&${query}`;
    };

    if (category === 'crafted') return `${API_URL}/api/instances/type/profession/drops?${query}`;
    if (category === 'delves') {
      return poolUrl([gameContext?.pools?.delves, gameContext?.pools?.prey]);
    }
    if (category === 'tier') return poolUrl([gameContext?.pools?.catalyst]);
    return selectedInstance
      ? `${API_URL}/api/instances/${selectedInstance}/drops?${query}`
      : null;
  }, [category, className, gameContext, selectedInstance, spec]);

  const requestedUrls = useRef(new Set<string>());
  useEffect(() => {
    if (!dropsUrl || (!isOpen && requestedUrls.current.has(dropsUrl))) return;
    requestedUrls.current.add(dropsUrl);
    const store = (data: DropMap | null) =>
      setDropsByUrl((current) => {
        const known = current[dropsUrl];
        const next = data ? keepIfSame(known, data) : (known ?? NO_DROPS);
        return next === known ? current : { ...current, [dropsUrl]: next };
      });
    fetchJson<DropMap>(dropsUrl).then(store, (e) => {
      console.error('Failed to fetch loot', e);
      store(null);
    });
  }, [dropsUrl, isOpen]);

  const loadedDrops = dropsUrl ? dropsByUrl[dropsUrl] : undefined;
  const drops = loadedDrops ?? NO_DROPS;
  const loading = dropsUrl ? !loadedDrops : !sourcesLoaded;

  return {
    instances,
    selectedInstance,
    setSelectedInstance,
    drops,
    loading,
    globalSearch,
    setGlobalSearch,
    localSearch,
    seasonConfig,
    gameContext,
    selectedDifficulty,
    setSelectedDifficulty,
    filterSlot,
    setFilterSlot,
    category,
    setCategory,
    upgradeTracks,
    itemTiers,
    setItemTiers,
    groupBy,
    setGroupBy,
    missives,
    itemMissives,
    setItemMissives,
    itemEmbellishments,
    setItemEmbellishments,
  };
}

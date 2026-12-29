import type { GameContext } from '../lib/api';
import { buildCraftedItem, chosenStatCount, type CraftedChoices } from '../lib/crafted-items';
import { getSourceTracks } from '../lib/source-tracks';
import type { DungeonCategory, SeasonConfigResponse, SourceTrackDef } from '../lib/types';
import type { DropItem, Instance, TrackInfo, UpgradeTracks } from './types';
import { encodeInstanceSelectionIds, getTrackLevels, parseInstanceSelectionIds } from './utils';

export type DropSourceKind = 'delves' | 'prey' | 'crafted' | 'pvp' | 'world_bosses' | 'bonus_roll';

/** A Drop Finder category: a dungeon list or one of the seasonal loot sources. */
export interface DropCategory {
  cat: DungeonCategory;
  instances: Instance[];
}

export interface DropSource extends DropCategory {
  kind: DropSourceKind;
  choices: SourceTrackDef[];
}

interface SourceDef {
  kind: DropSourceKind;
  label: string;
  /** Pool names in the game context. The backend matches them to the active season. */
  pools: string[];
  /** Sent with every item, so results can be grouped by kind of source. */
  sourceType: string;
  /** Item levels come from reward ranks. Other sources publish them on the item. */
  usesTracks: boolean;
}

const SOURCE_DEFS: SourceDef[] = [
  { kind: 'delves', label: 'Delves', pools: ['delves'], sourceType: 'delve', usesTracks: true },
  { kind: 'prey', label: 'Prey', pools: ['prey'], sourceType: 'prey', usesTracks: true },
  {
    kind: 'crafted',
    label: 'Crafted',
    pools: ['crafted_epic', 'crafted_rare', 'crafted_pvp'],
    sourceType: 'profession',
    usesTracks: false,
  },
  {
    kind: 'pvp',
    label: 'PvP',
    pools: ['pvp_conquest', 'pvp_honor', 'pvp_world'],
    sourceType: 'pvp',
    usesTracks: false,
  },
  {
    kind: 'world_bosses',
    label: 'World bosses',
    pools: [],
    sourceType: 'world-boss',
    usesTracks: true,
  },
  {
    kind: 'bonus_roll',
    label: 'Bonus rolls',
    pools: ['bonus_roll'],
    sourceType: 'bonus-roll',
    usesTracks: true,
  },
];

export function isWorldBossInstance(instance: Instance): boolean {
  return instance.name.toLowerCase().includes('world boss');
}

/** The seasonal sources the synced data has something for. Everything else is left out. */
export function buildDropSources(
  instances: Instance[],
  currentRaids: Instance[],
  context: GameContext | null,
  seasonConfig: SeasonConfigResponse | null,
  upgradeTracks: UpgradeTracks
): DropSource[] {
  const sources: DropSource[] = [];
  for (const def of SOURCE_DEFS) {
    const found =
      def.kind === 'world_bosses'
        ? currentRaids.filter(isWorldBossInstance)
        : def.pools.flatMap((pool) => {
            const id = context?.pools?.[pool];
            return id == null ? [] : instances.filter((instance) => instance.id === id);
          });
    const pools = found.filter((instance) => (instance.encounters?.length ?? 0) > 0);
    const choices = def.usesTracks ? getSourceTracks(seasonConfig, def.kind, upgradeTracks) : [];
    if (pools.length === 0 || (def.usesTracks && choices.length === 0)) continue;
    sources.push({
      kind: def.kind,
      instances: pools,
      choices,
      cat: {
        key: def.kind,
        label: def.label,
        poolInstanceId: 0,
        defaultDifficulty: '',
        difficulties: choices,
      },
    });
  }
  return sources;
}

/** What is selected when a category opens. Crafted starts with its best items only. */
export function defaultSourceSelection(source: DropSource | undefined): string {
  if (!source) return '';
  const pools = source.kind === 'crafted' ? source.instances.slice(0, 1) : source.instances;
  return encodeInstanceSelectionIds(pools.map((instance) => String(instance.id)));
}

/** A saved choice if it still exists, otherwise the best one that all its loot can have. */
export function pickSourceChoice(source: DropSource, saved?: string): SourceTrackDef | null {
  return (
    source.choices.find((choice) => choice.key === saved) ??
    source.choices.filter((choice) => !choice.raidOnly).at(-1) ??
    source.choices.at(-1) ??
    null
  );
}

/**
 * Checks a saved category and selection against the current season. Returns what to use instead,
 * or null when both are still valid.
 */
export function repairSelection(
  category: string,
  selectedId: string,
  raids: Instance[],
  categories: DropCategory[],
  sources: DropSource[]
): { category: string; selectedId: string } | null {
  if (!category) return null;
  const current = categories.find((entry) => entry.cat.key === category);
  const available = category === 'raids' ? raids : (current?.instances ?? []);
  const defaultFor = (key: string) =>
    defaultSourceSelection(sources.find((source) => source.kind === key));

  if (available.length === 0) {
    const first = raids.length > 0 ? 'raids' : (categories[0]?.cat.key ?? '');
    return first === category ? null : { category: first, selectedId: defaultFor(first) };
  }
  if (!selectedId || selectedId.startsWith('type:')) return null;
  const known = new Set(available.map((instance) => String(instance.id)));
  if (current && current.cat.poolInstanceId) known.add(String(current.cat.poolInstanceId));
  const ids = parseInstanceSelectionIds(selectedId);
  const kept = ids.filter((id) => known.has(id));
  if (kept.length === ids.length) return null;
  return { category, selectedId: encodeInstanceSelectionIds(kept) || defaultFor(category) };
}

export function getCraftedLevels(drops: Record<string, DropItem[]> | null): number[] {
  const levels = Object.values(drops ?? {})
    .flat()
    .flatMap((item) => item.crafted_levels ?? []);
  return [...new Set(levels)].filter((level) => level > 0).sort((a, b) => b - a);
}

export interface PreparedDrops {
  drops: Record<string, DropItem[]> | null;
  /** Items that cannot be used with the current choices, by reason. */
  leftOut: { needsStats: number; unknownStats: number; raidOnly: number; noItemLevel: number };
}

/**
 * Gives every item of a source its item level and source fields. The result uses `infoKey` as its
 * only difficulty, so the rest of the page treats it like dungeon loot.
 */
export function prepareSourceDrops(
  drops: Record<string, DropItem[]> | null,
  source: DropSource,
  infoKey: string,
  options: {
    choice: SourceTrackDef | null;
    upgradeTracks: UpgradeTracks;
    crafted: CraftedChoices;
    craftedLevel: number | null;
  }
): PreparedDrops {
  const leftOut = { needsStats: 0, unknownStats: 0, raidOnly: 0, noItemLevel: 0 };
  const sourceType = SOURCE_DEFS.find((def) => def.kind === source.kind)?.sourceType ?? '';
  const poolNames = new Map(source.instances.map((instance) => [instance.id, instance.name]));
  const trackLevels = options.choice
    ? getTrackLevels(options.choice.track, options.upgradeTracks)
    : null;

  const prepare = (item: DropItem): DropItem | null => {
    const base: DropItem = {
      ...item,
      // Only needed to build the item, not to sim it.
      embellishment_options: undefined,
      stats: undefined,
      crafted_levels: undefined,
      source_type: sourceType,
      instance_name:
        item.instance_name ||
        poolNames.get(Number(item.instance_id)) ||
        // The game data lists crafted items by profession.
        (source.kind === 'crafted' ? item.encounter || source.cat.label : source.instances[0].name),
      encounter: item.encounter || source.cat.label,
      difficulty_info: undefined,
    };
    const withInfo = (info: TrackInfo, extra: Partial<DropItem> = {}): DropItem => ({
      ...base,
      ...extra,
      dungeon_info: { [infoKey]: info },
    });

    if (source.kind === 'crafted') {
      const level = (item.crafted_levels ?? [])
        .filter((value) => value > 0 && value <= (options.craftedLevel ?? 0))
        .reduce((max, value) => Math.max(max, value), 0);
      if (level === 0) {
        leftOut.noItemLevel += 1;
        return null;
      }
      const crafted = buildCraftedItem(item, options.crafted);
      if (!crafted) {
        const statCount = chosenStatCount(item);
        if (statCount === 1 || statCount === 2) leftOut.needsStats += 1;
        else leftOut.unknownStats += 1;
        return null;
      }
      // A maximum crafting quality is not item rarity: crafted gear is Epic at best.
      const quality = Math.min(item.quality, 4);
      return withInfo({ ilvl: level, bonus_id: 0, quality }, { ...crafted, can_catalyst: false });
    }

    if (source.kind === 'pvp') {
      // Vendor tokens are listed at item level 1.
      if (!(item.ilevel > 1)) {
        leftOut.noItemLevel += 1;
        return null;
      }
      return withInfo({ ilvl: item.ilevel, bonus_id: 0, quality: item.quality });
    }

    const choice = options.choice;
    if (choice?.raidOnly && item.source_type === 'dungeon') {
      leftOut.raidOnly += 1;
      return null;
    }
    const mythic = item.difficulty_info?.mythic;
    if (choice?.raidOnly && choice.level === trackLevels?.at(-1)?.level && mythic?.fixed) {
      return withInfo({ ilvl: mythic.ilvl, bonus_id: mythic.bonus_id, quality: mythic.quality });
    }
    const rank = trackLevels?.find((entry) => entry.level === choice?.level);
    if (!choice || !rank) {
      leftOut.noItemLevel += 1;
      return null;
    }
    return withInfo({ ...rank, track: choice.track });
  };

  const prepared: Record<string, DropItem[]> = {};
  for (const [slot, items] of Object.entries(drops ?? {})) {
    const usable = items.map(prepare).filter((item): item is DropItem => item !== null);
    if (usable.length > 0) prepared[slot] = usable;
  }
  return { drops: Object.keys(prepared).length > 0 ? prepared : null, leftOut };
}

/** Embellishments that at least one of the listed items accepts. */
export function getEmbellishmentOptions(drops: Record<string, DropItem[]> | null) {
  const byId = new Map<number, NonNullable<DropItem['embellishment_options']>[number]>();
  for (const item of Object.values(drops ?? {}).flat()) {
    for (const option of item.embellishment_options ?? []) byId.set(option.item_id, option);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

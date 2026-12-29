import type { Instance } from '../drop-finder/types';
import type { DropPoolItem } from './drop-pool';
import {
  dropModeFor,
  dropSourceKind,
  dropSourceKindLabel,
  type DropMode,
  type DropSourceKind,
} from './drop-source-kinds';
import { calculateMeaningfulDifferenceThreshold, classifyDpsDifference } from './result-insights';
import type { ResultItem, TopGearResult } from './types';

export type { DropSourceKind } from './drop-source-kinds';

export type DropSourceSort = 'expected' | 'best' | 'chance';

export interface DropSourcePriority {
  key: string;
  kind: DropSourceKind;
  kindLabel: string;
  mode: DropMode;
  name: string;
  /** Distinct items this source can give, including the ones that were not simmed. */
  itemCount: number;
  notSimmedCount: number;
  upgradeCount: number;
  /** Average gain of one random item. Null when the item is not random. */
  expectedGain: number | null;
  /** Share of the items that are upgrades, 0 to 1. Null when the item is not random. */
  upgradeChance: number | null;
  /** False when only the simmed items are known, as in older results. */
  poolKnown: boolean;
  bestDelta: number;
  bestItemName: string;
}

export interface DropSourceContext {
  /** Everything the sources can give, from `parseDropPool`. */
  pool?: DropPoolItem[] | null;
  /** Items SimC did not know. Their results came from an empty slot. */
  skippedItemIds?: number[];
  /** Drop id by combination name, from `parseCatalystOrigins`. */
  catalystOrigins?: Map<string, number>;
}

type SourcedItem = Pick<
  ResultItem,
  'source_type' | 'encounter' | 'encounter_id' | 'instance_name' | 'instance_id'
>;

interface DropSource {
  key: string;
  kind: DropSourceKind;
  kindLabel: string;
  mode: DropMode;
  name: string;
}

interface SimmedDrop {
  result: TopGearResult;
  source: DropSource;
  /** The drop itself. Differs from the simmed item for Catalyst pieces and tier tokens. */
  dropId: number;
  itemId: number;
  ilevel: number;
  name: string;
  delta: number;
  /** The gain, or 0 when it is worse or inside the margin of error. */
  gain: number;
  usable: boolean;
}

interface DropGroup {
  source: DropSource;
  poolKnown: boolean;
  drops: Map<number, SimmedDrop[]>;
}

function normalize(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function sourceInstanceFor(item: SourcedItem, sourceInstances: Instance[]): Instance | undefined {
  const instanceId = Number(item.instance_id || 0);
  if (instanceId !== 0) {
    const byId = sourceInstances.find((instance) => instance.id === instanceId);
    if (byId) return byId;
  }

  const instanceName = normalize(item.instance_name);
  return instanceName
    ? sourceInstances.find((instance) => normalize(instance.name) === instanceName)
    : undefined;
}

/** World bosses are listed as a raid, so only the name tells them apart. */
function placeKind(type: unknown, instanceName?: string): DropSourceKind {
  const kind = dropSourceKind(type);
  return kind === 'raid' && normalize(instanceName).includes('world boss') ? 'world-boss' : kind;
}

/** Null only when the item says nothing at all about where it comes from. */
function sourceFor(item: SourcedItem, sourceInstances: Instance[]): DropSource | null {
  const instance = sourceInstanceFor(item, sourceInstances);
  const instanceName = item.instance_name || instance?.name;
  const type =
    dropSourceKind(item.source_type) === 'other' && dropSourceKind(instance?.type) !== 'other'
      ? instance?.type
      : item.source_type || instance?.type;
  const kind = placeKind(type, instanceName);

  // A bonus roll belongs to the boss or dungeon it is used on.
  const isBonusRoll = kind === 'bonus-roll';
  const instanceKind = placeKind(instance?.type, instanceName);
  const place = !isBonusRoll
    ? kind
    : instanceKind !== 'other' && instanceKind !== 'bonus-roll'
      ? instanceKind
      : item.encounter
        ? 'raid'
        : 'other';
  const perBoss = place === 'raid' || place === 'world-boss';

  const typeName = String(type || '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const name = String(
    (perBoss ? item.encounter || instanceName : instanceName || item.encounter) || typeName
  ).trim();
  if (!name) return null;

  const encounterId = Number(item.encounter_id || 0);
  const instanceId = Number(item.instance_id || 0);
  const stableId = perBoss
    ? encounterId > 0
      ? `${encounterId}:${instanceId > 0 ? instanceId : normalize(item.instance_name)}`
      : normalize(name)
    : instanceId !== 0
      ? String(instanceId)
      : normalize(name);
  const knowsPlace = isBonusRoll && place === instanceKind;

  return {
    key: `${isBonusRoll ? 'bonus-roll:' : ''}${place}:${stableId}`,
    kind,
    kindLabel: knowsPlace
      ? `${dropSourceKindLabel(kind)}, ${dropSourceKindLabel(place).toLowerCase()}`
      : dropSourceKindLabel(kind),
    mode: dropModeFor(type),
    name,
  };
}

function collectSimmedDrops(
  results: TopGearResult[],
  sourceInstances: Instance[],
  dpsError: number | undefined,
  { skippedItemIds = [], catalystOrigins }: DropSourceContext
): SimmedDrop[] {
  const skipped = new Set(skippedItemIds);
  const drops: SimmedDrop[] = [];
  for (const result of results) {
    const rawDelta = Number(result.delta);
    const delta = Number.isFinite(rawDelta) ? rawDelta : 0;
    // Combinations that dropped out early keep the larger error of their shorter run.
    const margin = calculateMeaningfulDifferenceThreshold(dpsError, result.dps_error);
    const isUpgrade = delta > 0 && classifyDpsDifference(delta, margin) !== 'within-noise';

    for (const item of result.items) {
      const itemId = Number(item.item_id);
      if (item.is_kept || !Number.isFinite(itemId) || itemId <= 0) continue;
      const source = sourceFor(item, sourceInstances);
      if (!source) continue;
      drops.push({
        result,
        source,
        dropId:
          catalystOrigins?.get(result.profileset_name || result.name) ||
          Number(item.drop_item_id) ||
          itemId,
        itemId,
        ilevel: Number(item.ilevel || 0),
        name: String(item.name || '').trim(),
        delta,
        gain: isUpgrade ? delta : 0,
        usable: !skipped.has(itemId),
      });
    }
  }
  return drops;
}

/** Puts every simmed variant of a drop (slot, upgrade level, Catalyst) under that one drop. */
function groupDrops(
  simmed: SimmedDrop[],
  sourceInstances: Instance[],
  pool?: DropPoolItem[] | null
): Map<string, DropGroup> {
  const groups = new Map<string, DropGroup>();
  const addDrops = (
    source: DropSource,
    dropId: number,
    drops: SimmedDrop[],
    poolKnown: boolean
  ) => {
    let group = groups.get(source.key);
    if (!group) {
      group = { source, poolKnown, drops: new Map() };
      groups.set(source.key, group);
    }
    group.drops.set(dropId, [...(group.drops.get(dropId) ?? []), ...drops]);
  };

  const byItemId = new Map<number, SimmedDrop[]>();
  for (const drop of simmed) {
    for (const id of new Set([drop.itemId, drop.dropId])) {
      const list = byItemId.get(id);
      if (list) list.push(drop);
      else byItemId.set(id, [drop]);
    }
  }

  const inPool = new Set<SimmedDrop>();
  for (const entry of pool ?? []) {
    const source = sourceFor(entry, sourceInstances);
    if (!source) continue;
    const own = byItemId.get(entry.item_id) ?? [];
    const catalystId = entry.catalyst_item_id ?? 0;
    // Set pieces keep the stats of the item they were made from, so only use another item's set
    // piece when the result does not say what it was made from.
    const hasOwnSetPiece = own.some((drop) => drop.itemId === catalystId);
    const matches = new Set(
      [...own, ...(hasOwnSetPiece ? [] : (byItemId.get(catalystId) ?? []))].filter(
        (drop) => drop.source.key === source.key || entry.ilevels.includes(drop.ilevel)
      )
    );
    for (const drop of matches) {
      if (drop.source.key === source.key) inPool.add(drop);
    }
    addDrops(source, entry.item_id, [...matches], true);
  }

  for (const drop of simmed) {
    if (!inPool.has(drop)) addDrops(drop.source, drop.dropId, [drop], false);
  }
  return groups;
}

export function filterResultsByDropSource(
  results: TopGearResult[],
  sourceKey: string,
  sourceInstances: Instance[] = [],
  context: DropSourceContext = {}
): TopGearResult[] {
  const simmed = collectSimmedDrops(results, sourceInstances, undefined, context);
  const group = groupDrops(simmed, sourceInstances, context.pool).get(sourceKey);
  if (!group) return [];
  const matching = new Set([...group.drops.values()].flat().map((drop) => drop.result));
  return results.filter((result) => matching.has(result));
}

/** Trash packs drop loot, but they are not a boss to go for. */
export function isTrashSource(name: string): boolean {
  return /^trash\b/i.test(name.trim());
}

/**
 * Sources to visit come first, then items the player can simply pick, then sources without an
 * upgrade. An average and a guaranteed item cannot be compared by size.
 */
function usefulness(source: DropSourcePriority): number {
  if (source.upgradeCount === 0) return 2;
  return source.expectedGain == null ? 1 : 0;
}

export function sortDropSources(
  sources: DropSourcePriority[],
  sort: DropSourceSort = 'expected'
): DropSourcePriority[] {
  const expected = (source: DropSourcePriority) => source.expectedGain ?? 0;
  const chance = (source: DropSourcePriority) => source.upgradeChance ?? 0;
  const best = (source: DropSourcePriority) => source.bestDelta;
  const order =
    sort === 'best'
      ? [best, expected, chance]
      : sort === 'chance'
        ? [chance, expected, best]
        : [expected, chance, best];

  return [...sources].sort((a, b) => {
    const trashOrder = Number(isTrashSource(a.name)) - Number(isTrashSource(b.name));
    if (trashOrder !== 0) return trashOrder;
    if (sort !== 'best' && usefulness(a) !== usefulness(b)) return usefulness(a) - usefulness(b);
    for (const value of order) {
      if (value(a) !== value(b)) return value(b) - value(a);
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * Rates each boss, dungeon or other source by what one drop from it is worth on average.
 * Every item counts once, with its best result. Items that are worse, inside the margin of error
 * or not simmed count as 0. Pass the DPS error, or every positive gain counts.
 */
export function buildDropSourcePriorities(
  results: TopGearResult[],
  sourceInstances: Instance[] = [],
  dpsError?: number,
  context: DropSourceContext = {}
): DropSourcePriority[] {
  const simmed = collectSimmedDrops(results, sourceInstances, dpsError, context);
  const sources: DropSourcePriority[] = [];

  for (const { source, poolKnown, drops } of groupDrops(
    simmed,
    sourceInstances,
    context.pool
  ).values()) {
    let totalGain = 0;
    let upgradeCount = 0;
    let notSimmedCount = 0;
    let best: SimmedDrop | null = null;
    for (const variants of drops.values()) {
      const usable = variants.filter((variant) => variant.usable);
      if (usable.length === 0) {
        notSimmedCount += 1;
        continue;
      }
      const gain = Math.max(...usable.map((variant) => variant.gain));
      totalGain += gain;
      if (gain > 0) upgradeCount += 1;
      for (const variant of usable) {
        if (!best || variant.delta > best.delta) best = variant;
      }
    }
    // Nothing from this source was simmed, so there is nothing to say about it.
    if (!best) continue;

    const isRandom = source.mode === 'random';
    sources.push({
      ...source,
      itemCount: drops.size,
      notSimmedCount,
      upgradeCount,
      expectedGain: isRandom ? totalGain / drops.size : null,
      upgradeChance: isRandom ? upgradeCount / drops.size : null,
      poolKnown,
      bestDelta: best.delta,
      bestItemName: best.name,
    });
  }

  return sortDropSources(sources);
}

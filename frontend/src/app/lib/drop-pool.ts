import type { DropItem } from '../drop-finder/types';
import { itemMatchesActiveLootSpec } from '../drop-finder/types';

/**
 * One item a source can give this character. Drop Finder sends the whole list with the sim, also
 * the items the user left out, so results can tell how likely an upgrade is.
 */
export interface DropPoolItem {
  item_id: number;
  /** The Catalyst version that was simmed for this item, if any. */
  catalyst_item_id?: number;
  /** Item levels it was simmed at. The same item from two bosses is only simmed once. */
  ilevels: number[];
  source_type: string;
  encounter: string;
  encounter_id: number;
  instance_name: string;
  instance_id: number;
  /** The dungeon difficulty that was simmed, such as "mythic" or "mythic+10". */
  dungeon_difficulty?: string;
}

type SourcedDropItem = DropItem & { encounter_id?: number; instance_id?: number };

function positiveId(value: unknown): number {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

/** Instance ids of grouped sources, such as all bonus rolls, are negative. */
function sourceId(value: unknown): number {
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : 0;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function buildDropPool({
  drops,
  activeSpecIds,
  classId,
  ilevelsFor,
  catalystIds,
  dungeonDifficulty,
}: {
  drops: Record<string, DropItem[]>;
  activeSpecIds: number[];
  classId: number | null;
  ilevelsFor: (item: DropItem) => number[];
  /** Catalyst item id by the id of the drop it was made from. */
  catalystIds?: Map<number, number>;
  dungeonDifficulty?: string;
}): DropPoolItem[] {
  return (Object.values(drops).flat() as SourcedDropItem[])
    .filter((item) => {
      if (!itemMatchesActiveLootSpec(item.specs, activeSpecIds, classId)) return false;
      // Same rule as the item list: without a known class, hide what the spec cannot use.
      return !(activeSpecIds.length === 0 && classId == null && item.off_spec === true);
    })
    .map((item) => {
      const catalystId = catalystIds?.get(item.item_id);
      return {
        item_id: item.item_id,
        ...(catalystId ? { catalyst_item_id: catalystId } : {}),
        ilevels: [...new Set(ilevelsFor(item))],
        source_type: text(item.source_type),
        encounter: text(item.encounter),
        encounter_id: sourceId(item.encounter_id),
        instance_name: text(item.instance_name),
        instance_id: sourceId(item.instance_id),
        ...(dungeonDifficulty ? { dungeon_difficulty: dungeonDifficulty } : {}),
      };
    });
}

/** Reads the pool of a finished sim. Null for older results and unusable data. */
export function parseDropPool(raw: unknown): DropPoolItem[] | null {
  if (!Array.isArray(raw)) return null;
  const pool = raw.flatMap((entry): DropPoolItem[] => {
    const itemId = positiveId(entry?.item_id);
    if (!itemId) return [];
    return [
      {
        item_id: itemId,
        catalyst_item_id: positiveId(entry.catalyst_item_id) || undefined,
        ilevels: Array.isArray(entry.ilevels) ? entry.ilevels.map(positiveId).filter(Boolean) : [],
        source_type: text(entry.source_type),
        encounter: text(entry.encounter),
        encounter_id: sourceId(entry.encounter_id),
        instance_name: text(entry.instance_name),
        instance_id: sourceId(entry.instance_id),
        dungeon_difficulty: text(entry.dungeon_difficulty) || undefined,
      },
    ];
  });
  return pool.length > 0 ? pool : null;
}

/**
 * Mythic+ loot comes from the chest at the end and vault loot from the vault, so no boss drops it.
 * Older results do not say how the dungeon was done, and count as having bosses.
 */
export function isBosslessDungeonPool(pool: DropPoolItem[] | null): boolean {
  return !!pool?.some((item) => /^(mythic\+|vault)/.test(item.dungeon_difficulty ?? ''));
}

/** Ids of the items SimC did not know. It simmed those with an empty slot. */
export function parseSkippedItemIds(raw: unknown): number[] {
  return Array.isArray(raw) ? raw.map((entry) => positiveId(entry?.item_id)).filter(Boolean) : [];
}

/**
 * Finds which drop each Catalyst set piece was made from, by combination name. SimC input names
 * the source item, which is the only link that results saved without a drop pool still have.
 */
export function parseCatalystOrigins(simcInput?: string | null): Map<string, number> {
  const origins = new Map<string, number>();
  const pattern = /^profileset\."([^"\n]+)"\+=[^\n]*,redirected_base_stats=(\d+)/gm;
  for (const [, name, id] of String(simcInput || '').matchAll(pattern)) {
    if (positiveId(id)) origins.set(name, Number(id));
  }
  return origins;
}

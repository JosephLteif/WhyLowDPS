/**
 * Late-season item boosts (Voidforged, Venomforged, ...).
 *
 * The rules come from the synced season data through `/api/game-context`, so a
 * new season needs no code change. A boost counts as applied when the item has
 * its bonus ID, the marker this app adds, or a finished track label together with
 * exactly the boosted item level, which the track alone cannot reach. Item level
 * by itself proves nothing, because other drops can share the same level.
 */
export interface ItemBoost {
  item_id: number;
  item_name: string;
  item_icon: string;
  label: string;
  bonus_id: number;
  item_level: number;
  slots: string[];
  track?: string | null;
  base_item_level?: number | null;
  /** Bonus IDs of the upgrade track this boost extends. */
  track_bonus_ids?: number[];
  crafted: boolean;
  /** False for boosts from earlier seasons, kept so old results stay readable. */
  active: boolean;
}

interface BoostableItem {
  slot?: string;
  ilevel?: number;
  bonus_ids?: number[];
  upgrade?: string;
  source_type?: string;
  simc_string?: string;
}

const SLOTS_BY_INVENTORY_TYPE: Record<number, string[]> = {
  1: ['head'],
  2: ['neck'],
  3: ['shoulder'],
  5: ['chest'],
  6: ['waist'],
  7: ['legs'],
  8: ['feet'],
  9: ['wrist'],
  10: ['hands'],
  11: ['finger'],
  12: ['trinket'],
  13: ['main_hand', 'off_hand'],
  14: ['off_hand'],
  15: ['main_hand'],
  16: ['back'],
  17: ['main_hand'],
  20: ['chest'],
  21: ['main_hand'],
  22: ['off_hand'],
  23: ['off_hand'],
  26: ['main_hand'],
};

const markerPattern = (itemId: number) => new RegExp(`(?:^|\\s)mod:${itemId}(?=\\s|$)`, 'gi');

/** Track and rank an upgrade label ends on, e.g. "Hero 4/6 -> Hero 6/6". */
function finalUpgrade(label: string | undefined) {
  const last = String(label || '')
    .split(/\s*(?:->|→)\s*/)
    .at(-1);
  const match = last?.match(/([A-Za-z]+)\s+(\d+)\s*\/\s*(\d+)/);
  return match
    ? { track: match[1].toLowerCase(), done: Number(match[2]) >= Number(match[3]) }
    : null;
}

function matchesTrack(boost: ItemBoost, track: string): boolean {
  return String(boost.track || '').toLowerCase() === track.toLowerCase();
}

/** An older season can use the same track name, so the item's bonus IDs decide. */
function isOnBoostTrack(item: BoostableItem, boost: ItemBoost, track: string): boolean {
  if (!matchesTrack(boost, track)) return false;
  const trackIds = boost.track_bonus_ids ?? [];
  return !trackIds.length || trackIds.some((id) => item.bonus_ids?.includes(id));
}

export function boostDelta(boost: ItemBoost | null | undefined): number {
  if (!boost?.base_item_level) return 0;
  return Math.max(0, boost.item_level - boost.base_item_level);
}

export function findBoostForTrack(
  inventoryType: number | undefined,
  track: string | undefined,
  boosts: ItemBoost[]
): ItemBoost | null {
  const slots = SLOTS_BY_INVENTORY_TYPE[Number(inventoryType)] ?? [];
  if (!track) return null;
  return (
    boosts.find(
      (boost) =>
        boost.active &&
        !boost.crafted &&
        matchesTrack(boost, track) &&
        boost.slots.some((slot) => slots.includes(slot))
    ) ?? null
  );
}

/** The boost that can be applied to an item that has finished its upgrade track. */
export function findEligibleBoost(item: BoostableItem, boosts: ItemBoost[]): ItemBoost | null {
  const upgrade = finalUpgrade(item.upgrade);
  if (!upgrade?.done) return null;
  const slot = String(item.slot || '').replace(/[12]$/, '');
  return (
    boosts.find(
      (boost) =>
        boost.active &&
        !boost.crafted &&
        isOnBoostTrack(item, boost, upgrade.track) &&
        boost.slots.includes(slot)
    ) ?? null
  );
}

/** Resolving gear again keeps the boosted item level but drops the marker. */
function isAtBoostedLevel(item: BoostableItem, boost: ItemBoost): boolean {
  return (
    boostDelta(boost) > 0 &&
    Number(item.ilevel || 0) === boost.item_level &&
    findEligibleBoost(item, [boost]) !== null
  );
}

export function findAppliedBoost(item: BoostableItem, boosts: ItemBoost[]): ItemBoost | null {
  const byBonus = boosts.find((boost) => item.bonus_ids?.includes(boost.bonus_id));
  if (byBonus) return byBonus;

  const marked = boosts.filter((boost) =>
    markerPattern(boost.item_id).test(String(item.source_type || ''))
  );
  const track = finalUpgrade(item.upgrade)?.track ?? '';
  return (
    marked.find((boost) => matchesTrack(boost, track)) ??
    marked[0] ??
    boosts.find((boost) => isAtBoostedLevel(item, boost)) ??
    null
  );
}

/** True when this app added the boost, so it can also remove it again. */
export function hasBoostMarker(item: BoostableItem, boost: ItemBoost): boolean {
  return (
    markerPattern(boost.item_id).test(String(item.source_type || '')) ||
    isAtBoostedLevel(item, boost)
  );
}

/** Replace the source of an item without losing the boosts applied to it. */
export function withSourceType(current: string | undefined, sourceType: string): string {
  const markers = String(current || '')
    .split(/\s+/)
    .filter((token) => /^mod:\d+$/i.test(token));
  return [sourceType, ...markers].filter(Boolean).join(' ');
}

export function withBoostMarker(sourceType: string | undefined, boost: ItemBoost): string {
  return `${withoutBoostMarker(sourceType, boost)} mod:${boost.item_id}`.trim();
}

function withoutBoostMarker(sourceType: string | undefined, boost: ItemBoost): string {
  return String(sourceType || '')
    .replace(markerPattern(boost.item_id), '')
    .replace(/\s+/g, ' ')
    .trim();
}

function setSimcIlevel(simc: string | undefined, ilevel: number): string {
  const text = String(simc || '');
  if (/(?:^|,)ilevel=\d+/.test(text)) {
    return text.replace(/((?:^|,)ilevel=)\d+/, `$1${ilevel}`);
  }
  return `${text},ilevel=${ilevel}`;
}

export function applyBoost<T extends BoostableItem>(item: T, boost: ItemBoost): T {
  return {
    ...item,
    ilevel: boost.item_level,
    simc_string: setSimcIlevel(item.simc_string, boost.item_level),
    source_type: withBoostMarker(item.source_type, boost),
  };
}

export function removeBoost<T extends BoostableItem>(item: T, boost: ItemBoost): T {
  const ilevel = boost.base_item_level || Number(item.ilevel || 0);
  return {
    ...item,
    ilevel,
    simc_string: setSimcIlevel(item.simc_string, ilevel),
    source_type: withoutBoostMarker(item.source_type, boost),
  };
}

export function boostWowheadUrl(boost: ItemBoost): string {
  return `https://www.wowhead.com/item=${boost.item_id}`;
}

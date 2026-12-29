import { INVENTORY_TYPE_TO_SLOT } from '../../lib/gear-utils';
import type { CharacterResolveInfo, ResolvedItem } from '../../lib/types';

export interface LocalGearItem {
  slot: string;
  simc_string: string;
  origin: string;
  /** How many of this weapon were added. Missing when it does not matter. */
  copies?: number;
  /** The export has this weapon too, at another item level. */
  also_in_bags?: boolean;
}

/** Every slot an item can go in, the same way the backend places items from the bags. */
export function slotsForItem(
  inventoryType: number,
  character: Pick<CharacterResolveInfo, 'can_dual_wield' | 'spec'>
): string[] {
  if (inventoryType === 11) return ['finger1', 'finger2'];
  if (inventoryType === 12) return ['trinket1', 'trinket2'];
  const eitherHand =
    (inventoryType === 13 && character.can_dual_wield) ||
    // Titan's Grip
    (inventoryType === 17 && character.spec === 'fury');
  if (eitherHand) return ['main_hand', 'off_hand'];
  return [INVENTORY_TYPE_TO_SLOT[inventoryType] ?? 'head'];
}

/** Changes how many of one added weapon there are. Two is the most a character can hold. */
export function changeCopies(
  items: LocalGearItem[],
  simcString: string,
  change: number
): LocalGearItem[] {
  return items.map((item) =>
    item.simc_string === simcString && item.copies
      ? { ...item, copies: Math.min(2, Math.max(1, item.copies + change)) }
      : item
  );
}

function simcNumber(item: LocalGearItem, key: 'id' | 'ilevel'): number {
  return Number(item.simc_string.match(new RegExp(`(?:^|,)${key}=(\\d+)`))?.[1]) || 0;
}

/** Copies per added weapon, by the text it was added with. */
export function countedCopies(items: LocalGearItem[]): Map<string, number> {
  return new Map(
    items.flatMap((item) => (item.copies ? [[item.simc_string, item.copies] as const] : []))
  );
}

/**
 * Whether there is only one of this added weapon, so it cannot be in both hands. Another version
 * with a different item level is another weapon, until both are raised to the same level.
 */
export function isSingleWeapon(
  items: LocalGearItem[],
  item: Pick<ResolvedItem, 'item_id' | 'ilevel' | 'origin' | 'slot'>,
  raisedToMax: boolean
): boolean {
  if (item.origin === 'equipped' || !/_hand$/.test(item.slot)) return false;
  const same = items.filter(
    (added) =>
      added.copies &&
      simcNumber(added, 'id') === item.item_id &&
      (raisedToMax || simcNumber(added, 'ilevel') === item.ilevel)
  );
  if (raisedToMax && same.some((added) => added.also_in_bags)) return false;
  return same.reduce((sum, added) => sum + (added.copies ?? 0), 0) === 1;
}

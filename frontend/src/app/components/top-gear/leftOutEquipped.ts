import type { ResolvedItem, ResolveGearResponse } from '../../lib/types';

export function pairedTopGearSlot(slot: string): string | null {
  if (slot === 'finger1') return 'finger2';
  if (slot === 'finger2') return 'finger1';
  if (slot === 'trinket1') return 'trinket2';
  if (slot === 'trinket2') return 'trinket1';
  return null;
}

function uidIdentity(uid: string): string {
  const index = uid.lastIndexOf(':');
  return index >= 0 ? uid.slice(0, index) : uid;
}

function uidCoreKey(uid: string): string | null {
  const parts = uid.split(':');
  const itemId = Number(parts[0]);
  if (!Number.isFinite(itemId) || itemId <= 0) return null;
  const origin = parts.find((part) => part === 'equipped' || part === 'bags' || part === 'vault');
  return origin ? `${itemId}:${origin}` : null;
}

function itemCoreKey(item: Pick<ResolvedItem, 'item_id' | 'origin'>): string {
  return `${item.item_id}:${item.origin}`;
}

export function uidMatchesItem(uid: string, item: ResolvedItem): boolean {
  const uidHasRedirectedBaseStats = /:r\d+(?=:|$)/.test(uid);
  const itemInheritsBaseStats = /(?:^|,)redirected_base_stats=\d+(?:,|$)/.test(item.simc_string);
  if (uid === item.uid) return true;
  // Broad item ID matching would reselect both the inherited-stats and base tier variants.
  if (uidHasRedirectedBaseStats || itemInheritsBaseStats) {
    return uidIdentity(uid) === uidIdentity(item.uid);
  }
  return uidIdentity(uid) === uidIdentity(item.uid) || uidCoreKey(uid) === itemCoreKey(item);
}

/** Ticked items that are not worn. A worn ring is also listed as an option for the other slot. */
export function tickedAlternatives(
  resolved: ResolveGearResponse,
  selectedUids: Record<string, Set<string>>,
  slots: string[]
): ResolvedItem[] {
  return slots.flatMap((slot) => {
    const uids = [...(selectedUids[slot] ?? [])];
    return (resolved.slots[slot]?.alternatives ?? []).filter(
      (item) => item.origin !== 'equipped' && uids.some((uid) => uidMatchesItem(uid, item))
    );
  });
}

/**
 * The unticked equipped items the sim can really do without.
 *
 * Every slot needs something to wear, so an unticked item is still worn when nothing can take its
 * place. Rings and trinkets share two slots and the same item cannot be worn twice, so there two
 * different items have to remain.
 */
export function usableLeftOut(
  resolved: ResolveGearResponse,
  selectedUids: Record<string, Set<string>>,
  leftOut: string[],
  isSingle: (item: ResolvedItem) => boolean = () => false
): string[] {
  // One new weapon cannot fill both hands, so then a worn one is still needed next to it.
  const hands = ['main_hand', 'off_hand'];
  const handItems = tickedAlternatives(resolved, selectedUids, hands);
  const needsWornWeapon =
    new Set(handItems.map((item) => `${item.item_id}:${item.ilevel}`)).size === 1 &&
    handItems.every(isSingle) &&
    hands.every((hand) => leftOut.includes(hand) && resolved.slots[hand]?.equipped);

  return leftOut.filter((slot) => {
    if (!resolved.slots[slot]?.equipped) return false;
    if (needsWornWeapon && hands.includes(slot)) return false;
    const paired = pairedTopGearSlot(slot);
    const slots = paired ? [slot, paired] : [slot];
    const worn = slots.filter((s) => resolved.slots[s]?.equipped);
    const remaining = new Set([
      ...worn.filter((s) => !leftOut.includes(s)).map((s) => resolved.slots[s].equipped!.item_id),
      ...tickedAlternatives(resolved, selectedUids, slots).map((item) => item.item_id),
    ]);
    return remaining.size >= worn.length;
  });
}

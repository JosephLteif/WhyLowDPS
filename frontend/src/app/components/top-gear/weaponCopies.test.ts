import { describe, expect, it } from 'vitest';
import type { ResolveGearResponse } from '../../lib/types';
import { usableLeftOut } from './leftOutEquipped';
import {
  changeCopies,
  countedCopies,
  isSingleWeapon,
  type LocalGearItem,
  slotsForItem,
} from './weaponCopies';

describe('slotsForItem', () => {
  const slots = (type: number, spec: string, can_dual_wield: boolean) =>
    slotsForItem(type, { spec, can_dual_wield });

  it('puts a weapon in both hands only when the class can hold it there', () => {
    expect(slots(13, 'outlaw', true)).toEqual(['main_hand', 'off_hand']);
    expect(slots(13, 'frost', false)).toEqual(['main_hand']);
    expect(slots(17, 'fury', true)).toEqual(['main_hand', 'off_hand']);
    expect(slots(17, 'arms', false)).toEqual(['main_hand']);
  });

  it('puts bows, guns and wands in the main hand', () => {
    expect(slots(15, 'marksmanship', false)).toEqual(['main_hand']);
    expect(slots(26, 'marksmanship', false)).toEqual(['main_hand']);
  });
});

describe('weapon copies', () => {
  const sword = { slot: 'main_hand', simc_string: ',id=7,ilevel=300', origin: 'bags', copies: 1 };

  it('knows which weapons there is only one of', () => {
    const inHand = { item_id: 7, ilevel: 300, origin: 'bags' as const, slot: 'off_hand' };
    const better = { ...sword, simc_string: ',id=7,ilevel=310' };
    const single = (items: LocalGearItem[], raisedToMax = false) =>
      isSingleWeapon(items, inHand, raisedToMax);

    expect(single([sword])).toBe(true);
    expect(single(changeCopies([sword], sword.simc_string, 1))).toBe(false);
    expect(single([{ ...sword, copies: undefined }])).toBe(false);
    expect(isSingleWeapon([sword], { ...inHand, origin: 'equipped' as const }, false)).toBe(false);

    // Two versions are two weapons, which look the same once both are raised to the same level.
    expect(single([sword, better])).toBe(true);
    expect(single([sword, better], true)).toBe(false);
    expect(single([{ ...sword, also_in_bags: true }])).toBe(true);
    expect(single([{ ...sword, also_in_bags: true }], true)).toBe(false);
    expect([...countedCopies([sword])]).toEqual([[sword.simc_string, 1]]);
  });

  it('stays between one and two', () => {
    const count = (start: number, change: number) =>
      changeCopies([{ ...sword, copies: start }], sword.simc_string, change)[0].copies;
    expect([count(1, 1), count(2, 1), count(1, -1)]).toEqual([2, 2, 1]);
  });

  it('keeps a worn weapon when one new weapon cannot fill both hands', () => {
    const item = (id: number, slot: string, origin: string) => ({
      uid: `${id}::${origin}:${slot}`,
      item_id: id,
      slot,
      origin,
      simc_string: `,id=${id}`,
    });
    const hand = (slot: string, worn: number) => ({
      equipped: item(worn, slot, 'equipped'),
      alternatives: [item(7, slot, 'bags')],
    });
    const resolved = {
      slots: { main_hand: hand('main_hand', 1), off_hand: hand('off_hand', 2) },
    } as unknown as ResolveGearResponse;
    const ticked = {
      main_hand: new Set(['7::bags:main_hand']),
      off_hand: new Set(['7::bags:off_hand']),
    };
    const both = ['main_hand', 'off_hand'];
    expect(usableLeftOut(resolved, ticked, both, () => true)).toEqual([]);
    expect(usableLeftOut(resolved, ticked, both)).toEqual(both);
    expect(usableLeftOut(resolved, ticked, ['off_hand'], () => true)).toEqual(['off_hand']);
  });
});

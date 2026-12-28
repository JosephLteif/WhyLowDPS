import { describe, expect, it } from 'vitest';
import type { DropItem } from '../drop-finder/types';
import {
  buildDropPool,
  parseCatalystOrigins,
  parseDropPool,
  parseSkippedItemIds,
} from './drop-pool';

const drop = (itemId: number, overrides: Record<string, unknown> = {}) =>
  ({
    item_id: itemId,
    name: `Item ${itemId}`,
    encounter: 'Boss',
    encounter_id: 11,
    instance_name: 'Raid',
    instance_id: -91,
    source_type: 'raid',
    ...overrides,
  }) as unknown as DropItem;

describe('buildDropPool', () => {
  it('lists what the loot spec can get, with the simmed levels and Catalyst item', () => {
    const pool = buildDropPool({
      drops: { Head: [drop(1), drop(2, { specs: [71] })], Neck: [drop(3, { specs: [72] })] },
      activeSpecIds: [71],
      classId: 1,
      ilevelsFor: () => [700, 700, 710],
      catalystIds: new Map([[1, 90]]),
    });
    expect(pool.map((entry) => entry.item_id)).toEqual([1, 2]);
    expect(pool[0]).toEqual({
      item_id: 1,
      catalyst_item_id: 90,
      ilevels: [700, 710],
      source_type: 'raid',
      encounter: 'Boss',
      encounter_id: 11,
      instance_name: 'Raid',
      instance_id: -91,
    });
    expect(parseDropPool(JSON.parse(JSON.stringify(pool)))).toEqual([
      pool[0],
      { ...pool[1], catalyst_item_id: undefined },
    ]);
  });
});

describe('reading saved results', () => {
  it.each([undefined, null, 'broken', {}, [], [null, 5, { item_id: 'x' }, { item_id: -1 }]])(
    'treats %j as an unknown pool',
    (raw) => {
      expect(parseDropPool(raw)).toBeNull();
    }
  );

  it('keeps usable pool entries and repairs bad fields', () => {
    expect(
      parseDropPool([null, { item_id: 5, ilevels: 'x', encounter: 7, instance_id: 'y' }])
    ).toEqual([
      {
        item_id: 5,
        catalyst_item_id: undefined,
        ilevels: [],
        source_type: '',
        encounter: '',
        encounter_id: 0,
        instance_name: '',
        instance_id: 0,
      },
    ]);
  });

  it('reads the ids of skipped items', () => {
    expect(parseSkippedItemIds([{ item_id: 4, equipped: false }, null, {}])).toEqual([4]);
    expect(parseSkippedItemIds(undefined)).toEqual([]);
  });

  it('finds the source item of Catalyst set pieces', () => {
    const input =
      'mage="A"\nhead=,id=1,redirected_base_stats=9\nprofileset."Combo 2"+=head=,id=5\nprofileset."Combo 3"+=head=,id=90,bonus_id=1/2,redirected_base_stats=5,ilevel=700';
    expect([...parseCatalystOrigins(input)]).toEqual([['Combo 3', 5]]);
    expect(parseCatalystOrigins(null).size).toBe(0);
  });
});

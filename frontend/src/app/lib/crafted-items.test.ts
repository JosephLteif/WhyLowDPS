import { describe, expect, it } from 'vitest';
import {
  buildCraftedItem,
  detectCraftedStatPair,
  getSingleStatOptions,
  getStatPairOptions,
} from './crafted-items';

const missives = [
  { token: 'crit/mastery', label: 'Critical Strike / Mastery', bonus_ids: [1] },
  { token: 'haste/mastery', label: 'Haste / Mastery', bonus_ids: [2] },
  { token: 'new_stat/haste', label: 'Unknown', bonus_ids: [3] },
];
const embellishment = {
  id: 9,
  item_id: 90,
  name: 'Lining',
  icon: '',
  quality: 3,
  bonus_ids: [7, 8],
};

describe('crafted stats', () => {
  it('offers only pairs SimulationCraft understands', () => {
    expect(getStatPairOptions(missives).map((option) => option.token)).toEqual([
      'crit/mastery',
      'haste/mastery',
    ]);
    expect(getSingleStatOptions(missives).map((option) => option.token)).toEqual([
      'crit',
      'haste',
      'mastery',
    ]);
    expect(getSingleStatOptions([])).toEqual([]);
  });

  it('reads the most used pair from equipped gear, not from bags or old choices', () => {
    const pairs = getStatPairOptions(missives);
    const simc = [
      'wrist=,id=1,crafted_stats=49/36',
      'back=,id=2,crafted_stats=36/49',
      'neck=,id=3,crafted_stats=32/49',
      '# head=,id=4,crafted_stats=32/49',
      '# head=,id=5,crafted_stats=32/49',
      'feet=,id=6,crafted_stats=99/98',
    ].join('\n');
    expect(detectCraftedStatPair(simc, pairs)).toBe('haste/mastery');
    expect(detectCraftedStatPair('head=,id=1', pairs)).toBeNull();
  });

  it('builds items with their stats and refuses items that still need some', () => {
    const choices = { pair: missives[1], single: null, embellishmentId: 90 };
    const twoStats = { item_id: 5, stats: [{ id: 24 }, { id: 25 }], crafted_base_bonus_ids: [4] };
    expect(
      buildCraftedItem({ ...twoStats, embellishment_options: [embellishment] }, choices)
    ).toEqual({
      bonus_ids: [4, 2, 7, 8],
      simc_string: ',id=5,bonus_id=4/2/7/8,crafted_stats=36/49',
    });
    expect(buildCraftedItem(twoStats, { ...choices, pair: null })).toBeNull();
    expect(buildCraftedItem({ item_id: 6, stats: [{ id: 24 }] }, choices)).toBeNull();
    expect(
      buildCraftedItem(
        { item_id: 6, stats: [{ id: 24 }] },
        { ...choices, single: { token: 'mastery', label: 'Mastery' } }
      )?.simc_string
    ).toBe(',id=6,crafted_stats=49');
    expect(buildCraftedItem({ item_id: 7 }, choices)).toBeNull();
    expect(buildCraftedItem({ item_id: 8, stats: [{ id: 32 }] }, choices)?.simc_string).toBe(
      ',id=8'
    );
  });
});

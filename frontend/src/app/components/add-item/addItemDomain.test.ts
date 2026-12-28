import { describe, expect, it } from 'vitest';
import { getFixedDropTier, getMappedTrackName, resolveUpgradeLevel } from './addItemDomain';

describe('resolveUpgradeLevel', () => {
  const tier = { level: 2, maxLevel: 6 };

  it('keeps the level an item drops at until something is chosen', () => {
    expect(resolveUpgradeLevel(tier, undefined, null)).toBe(2);
  });

  it('applies the shared level, limited to what the item allows', () => {
    expect(resolveUpgradeLevel(tier, undefined, 4)).toBe(4);
    expect(resolveUpgradeLevel({ ...tier, maxLevel: 3 }, undefined, 6)).toBe(3);
  });

  it('never lets the shared level lower an item below its drop level', () => {
    expect(resolveUpgradeLevel({ level: 4, maxLevel: 6 }, undefined, 2)).toBe(4);
    expect(resolveUpgradeLevel({ level: 4, maxLevel: 6 }, 2, null)).toBe(2);
  });

  it('never lets the shared level select the seasonal boost', () => {
    expect(resolveUpgradeLevel({ level: 1, maxLevel: 1 }, undefined, 2)).toBe(1);
  });

  it('lets one item override the shared level, boost included', () => {
    expect(resolveUpgradeLevel(tier, 5, 3)).toBe(5);
    expect(resolveUpgradeLevel(tier, 7, 3)).toBe(7);
  });
});

const fixed = { ilvl: 344, bonus_id: 13848, quality: 4, fixed: true };

describe('fixed Mythic drops', () => {
  it('have no upgrade track, unlike other raid loot', () => {
    expect(getMappedTrackName('mythic', fixed)).toBe('');
    expect(getMappedTrackName('mythic', { track: 'Myth' })).toBe('Myth');
    expect(getMappedTrackName('heroic', null)).toBe('Hero');
  });

  it('resolve to a single rank at their own item level', () => {
    expect(getFixedDropTier(fixed)).toMatchObject({
      track: '',
      level: 1,
      maxLevel: 1,
      ilvl: 344,
      bonus_id: 13848,
    });
    expect(getFixedDropTier({ track: 'Myth', level: 3, ilvl: 324 })).toBeNull();
    expect(getFixedDropTier(null)).toBeNull();
  });
});

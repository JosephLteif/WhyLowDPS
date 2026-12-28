import { describe, expect, it } from 'vitest';
import { getFixedDropTier, getMappedTrackName } from './addItemDomain';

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

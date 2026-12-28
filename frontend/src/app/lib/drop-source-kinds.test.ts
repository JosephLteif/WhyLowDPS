import { describe, expect, it } from 'vitest';
import { dropModeFor, dropSourceKind, sourceTypeText } from './drop-source-kinds';

describe('drop source kinds', () => {
  it.each([
    ['raid', 'raid', 'random'],
    ['expansion-dungeon', 'dungeon', 'random'],
    ['mplus-chest', 'dungeon', 'random'],
    ['delve-mid2', 'delve', 'random'],
    ['prey-mid1', 'prey', 'random'],
    ['World Boss', 'world-boss', 'random'],
    ['bonus-roll', 'bonus-roll', 'random'],
    ['bonus_roll', 'bonus-roll', 'random'],
    ['professionMidnightEpic', 'crafted', 'chosen'],
    ['professionMidnightPvp', 'crafted', 'chosen'],
    ['pvp-world', 'pvp', 'chosen'],
    ['catalyst', 'catalyst', 'chosen'],
    ['vendor', 'vendor', 'chosen'],
    ['something-new', 'other', 'unknown'],
    ['', 'other', 'unknown'],
    [undefined, 'other', 'unknown'],
  ])('reads %s as %s (%s)', (type, kind, mode) => {
    expect(dropSourceKind(type)).toBe(kind);
    expect(dropModeFor(type)).toBe(mode);
  });
});

describe('sourceTypeText', () => {
  it.each([
    ['bonus-roll', 'Bonus roll'],
    ['world-boss', 'World boss'],
    ['delve', 'Delve'],
    ['raid', 'raid'],
    ['Drop Finder Result', 'Drop Finder Result'],
    ['', ''],
  ])('shows %j as %j', (type, text) => {
    expect(sourceTypeText(type)).toBe(text);
  });
});

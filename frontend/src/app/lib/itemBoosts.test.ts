import { describe, expect, it } from 'vitest';
import {
  applyBoost,
  boostDelta,
  findAppliedBoost,
  findBoostForTrack,
  findEligibleBoost,
  type ItemBoost,
  hasBoostMarker,
  removeBoost,
  withSourceType,
} from './itemBoosts';

const boost = (overrides: Partial<ItemBoost>): ItemBoost => ({
  item_id: 280562,
  item_name: 'Ascendant Venomstone',
  item_icon: 'inv_venomstone',
  label: 'Venomforged',
  bonus_id: 12856,
  item_level: 341,
  slots: ['main_hand', 'off_hand', 'trinket', 'neck'],
  track: 'Myth',
  base_item_level: 334,
  crafted: false,
  active: true,
  ...overrides,
});

const MYTH = boost({});
const HERO = boost({ bonus_id: 12848, item_level: 328, track: 'Hero', base_item_level: 321 });
const OLD = boost({
  item_id: 268552,
  bonus_id: 13654,
  item_name: 'Ascendant Voidcore',
  active: false,
});
const BOOSTS = [HERO, MYTH, OLD];

const item = (overrides = {}) => ({
  slot: 'trinket1',
  ilevel: 334,
  bonus_ids: [12854],
  upgrade: 'Myth 6/6',
  source_type: 'raid',
  tag: '',
  simc_string: 'trinket1=,id=1,bonus_id=12854',
  ...overrides,
});

describe('item boosts', () => {
  it('offers the active boost that matches the slot and a finished track', () => {
    expect(findEligibleBoost(item(), BOOSTS)).toBe(MYTH);
    expect(findEligibleBoost(item({ slot: 'neck', upgrade: 'Hero 4/6 -> Hero 6/6' }), BOOSTS)).toBe(
      HERO
    );
    expect(findEligibleBoost(item({ upgrade: 'Myth 5/6' }), BOOSTS)).toBeNull();
    expect(findEligibleBoost(item({ slot: 'chest' }), BOOSTS)).toBeNull();
    expect(findEligibleBoost(item({ upgrade: 'Champion 6/6' }), BOOSTS)).toBeNull();
  });

  it('offers nothing when the season has no boosts', () => {
    expect(findEligibleBoost(item(), [])).toBeNull();
    expect(findEligibleBoost(item(), [OLD])).toBeNull();
  });

  it('never infers a boost from item level alone', () => {
    expect(findAppliedBoost(item({ ilevel: 344 }), BOOSTS)).toBeNull();
    expect(findAppliedBoost(item({ ilevel: 389 }), BOOSTS)).toBeNull();
  });

  it('recognises in-game boosts by bonus id and app boosts by marker', () => {
    expect(findAppliedBoost(item({ upgrade: '', bonus_ids: [1, 12856] }), BOOSTS)).toBe(MYTH);
    expect(findAppliedBoost(item({ source_type: 'raid mod:280562' }), BOOSTS)).toBe(MYTH);
    expect(findAppliedBoost(item({ source_type: 'mod:268552' }), BOOSTS)).toBe(OLD);
  });

  it('sets the published item level and restores the track level on removal', () => {
    const boosted = applyBoost(item(), MYTH);
    expect(boosted.ilevel).toBe(341);
    expect(boosted.simc_string).toBe('trinket1=,id=1,bonus_id=12854,ilevel=341');
    expect(boosted.source_type).toBe('raid mod:280562');
    expect(applyBoost(boosted, MYTH)).toEqual(boosted);

    const restored = removeBoost(boosted, MYTH);
    expect(restored.ilevel).toBe(334);
    expect(restored.source_type).toBe('raid');
    expect(restored.simc_string).toBe('trinket1=,id=1,bonus_id=12854,ilevel=334');
  });

  it('ignores a finished track of an older season with the same name', () => {
    const current = boost({ track_bonus_ids: [12849, 12854] });
    const old = item({ ilevel: 170, upgrade: 'Myth 8/8', bonus_ids: [13446] });
    expect(findEligibleBoost(old, [current])).toBeNull();
    expect(findEligibleBoost(item(), [current])).toBe(current);
  });

  it('never offers a crafted boost for a track item', () => {
    expect(findEligibleBoost(item(), [boost({ crafted: true })])).toBeNull();
  });

  it('still knows an app boost after the gear is resolved again', () => {
    const resolvedAgain = { ...applyBoost(item(), MYTH), source_type: '' };
    expect(findAppliedBoost(resolvedAgain, BOOSTS)).toBe(MYTH);
    expect(hasBoostMarker(resolvedAgain, MYTH)).toBe(true);
    expect(removeBoost(resolvedAgain, MYTH).ilevel).toBe(334);
  });

  it('keeps the boost when the source of an item changes', () => {
    expect(withSourceType('raid mod:280562', 'wishlist')).toBe('wishlist mod:280562');
    expect(withSourceType('wishlist mod:280562', '')).toBe('mod:280562');
    expect(withSourceType('raid', '')).toBe('');
  });

  it('matches loot by inventory type and track', () => {
    expect(findBoostForTrack(12, 'Myth', BOOSTS)).toBe(MYTH);
    expect(findBoostForTrack(2, 'Hero', BOOSTS)).toBe(HERO);
    expect(findBoostForTrack(26, 'Myth', BOOSTS)).toBe(MYTH);
    expect(findBoostForTrack(5, 'Myth', BOOSTS)).toBeNull();
    expect(findBoostForTrack(12, 'Champion', BOOSTS)).toBeNull();
    expect(boostDelta(MYTH)).toBe(7);
  });
});

import { describe, expect, it } from 'vitest';
import { comparableLiveStats, normalizeLiveCharacterStats } from './stat-snapshot';

describe('normalizeLiveCharacterStats', () => {
  it('reads the Versatility percent from the damage bonus and keeps the rating', () => {
    const snapshot = normalizeLiveCharacterStats({
      versatility: 429,
      versatility_damage_done_bonus: 7.9444447,
    });
    expect(snapshot?.versatility).toEqual({ rating: 429, percent: 7.94 });
  });

  it('keeps a zero Versatility bonus as 0%', () => {
    const snapshot = normalizeLiveCharacterStats({
      versatility: 0,
      versatility_damage_done_bonus: 0,
    });
    expect(snapshot?.versatility).toEqual({ rating: 0, percent: 0 });
  });

  it('never uses the Versatility rating as a percent when the bonus is missing', () => {
    const snapshot = normalizeLiveCharacterStats({ versatility: 429 });
    expect(snapshot?.versatility).toEqual({ rating: 429, percent: null });
  });

  it('uses spell haste, because melee haste can include attack speed bonuses', () => {
    const snapshot = normalizeLiveCharacterStats({
      melee_haste: { rating_normalized: 692, value: 57.967712 },
      spell_haste: { rating_normalized: 692, value: 21.51363 },
    });
    expect(snapshot?.haste).toEqual({ rating: 692, percent: 21.51 });
  });

  it('falls back to melee haste when spell haste is missing', () => {
    const snapshot = normalizeLiveCharacterStats({
      melee_haste: { rating_normalized: 293, value: 6.66 },
    });
    expect(snapshot?.haste).toEqual({ rating: 293, percent: 6.66 });
  });

  it('reads every stat in the panel from a real Windwalker Monk response', () => {
    const snapshot = normalizeLiveCharacterStats({
      strength: { base: 265, effective: 265 },
      agility: { base: 622, effective: 2217 },
      intellect: { base: 620, effective: 620 },
      stamina: { base: 4600, effective: 34815 },
      melee_crit: { rating_bonus: 24.369566, rating_normalized: 1121, value: 38.369568 },
      spell_crit: { rating_bonus: 24.369566, rating_normalized: 1121, value: 38.369568 },
      melee_haste: { rating_bonus: 15.727274, rating_normalized: 692, value: 57.967712 },
      spell_haste: { rating_bonus: 15.727274, rating_normalized: 692, value: 21.51363 },
      mastery: { rating_bonus: 26.62875, rating_normalized: 526, value: 45.25875 },
      versatility: 429,
      versatility_damage_done_bonus: 7.9444447,
    });
    expect(snapshot).toEqual({
      source: 'live',
      primary: { key: 'agility', label: 'Agility', value: 2217 },
      stamina: { value: 34815 },
      crit: { rating: 1121, percent: 38.37 },
      haste: { rating: 692, percent: 21.51 },
      mastery: { rating: 526, percent: 45.26 },
      versatility: { rating: 429, percent: 7.94 },
    });
  });
});

describe('comparableLiveStats', () => {
  const agility = normalizeLiveCharacterStats({ agility: { effective: 2217 } });
  const intellect = normalizeLiveCharacterStats({ intellect: { effective: 2950 } });

  it('keeps live stats when the main stat matches', () => {
    expect(comparableLiveStats(agility, agility)).toBe(agility);
  });

  it('drops live stats from a spec with another main stat', () => {
    expect(comparableLiveStats(intellect, agility)).toBeNull();
  });

  it('keeps live stats when the sim has no stats of its own', () => {
    expect(comparableLiveStats(intellect, null)).toBe(intellect);
  });
});

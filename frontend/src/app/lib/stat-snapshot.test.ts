import { describe, expect, it } from 'vitest';
import { normalizeLiveCharacterStats } from './stat-snapshot';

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
});

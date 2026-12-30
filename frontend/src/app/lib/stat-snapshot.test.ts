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
});

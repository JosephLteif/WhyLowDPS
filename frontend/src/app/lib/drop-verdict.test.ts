import { describe, expect, it } from 'vitest';
import type { TopGearResult } from './types';
import { getDropVerdict } from './drop-verdict';

function result(delta: number, names: string[] = [], extra: Partial<TopGearResult> = {}) {
  return {
    name: delta === 0 ? 'Currently Equipped' : `Combo ${delta}`,
    dps: 100_000 + delta,
    delta,
    items: names.map((name, index) => ({
      slot: `slot${index}`,
      item_id: index + 1,
      ilevel: 300,
      name,
      is_kept: false,
    })),
    ...extra,
  } as unknown as TopGearResult;
}

// An error of 100 DPS puts the margin for a difference at about 277 DPS.
const base = { baseDps: 100_000, dpsError: 100 };

describe('getDropVerdict', () => {
  it('names the best drop when it clears the margin of error', () => {
    const verdict = getDropVerdict({
      ...base,
      results: [result(500, ['Band']), result(2_000, ['Sunfire Ring']), result(0)],
    });
    expect(verdict.kind).toBe('upgrade');
    expect(verdict.title).toBe('Best drop');
    expect(verdict.item?.name).toBe('Sunfire Ring');
    expect(verdict.delta).toBe(2_000);
    expect(verdict.percent).toBeCloseTo(2);
    expect(verdict.detail).toBe('This gain is larger than the margin of error.');
  });

  it('skips kept items and entries that are not items', () => {
    const best = result(2_000, ['Kept', 'Flask', 'New']);
    best.items[0].is_kept = true;
    best.items[1].item_id = 0;
    expect(getDropVerdict({ ...base, results: [best, result(0)] }).item?.name).toBe('New');
  });

  it('mentions other drops that are about as good', () => {
    const verdict = getDropVerdict({
      ...base,
      results: [result(2_000, ['A']), result(1_900, ['B']), result(900, ['C']), result(0)],
    });
    expect(verdict.detail).toContain('1 other drop is about as good');
  });

  it('says a gain inside the margin of error is too close to call', () => {
    const verdict = getDropVerdict({ ...base, results: [result(200, ['A']), result(0)] });
    expect(verdict.kind).toBe('close');
    expect(verdict.title).toBe('Too close to call');
  });

  it('uses the error of the drop itself, which is larger after a short first stage', () => {
    const early = result(500, ['A'], { dps_error: 300 });
    expect(getDropVerdict({ ...base, results: [early, result(0)] }).kind).toBe('close');
  });

  it('reassures the player when every drop is worse', () => {
    const verdict = getDropVerdict({
      ...base,
      results: [result(0), result(-900, ['A']), result(-400, ['B'])],
    });
    expect(verdict.kind).toBe('keep');
    expect(verdict.title).toBe('No upgrades in these drops');
    expect(verdict.detail).toContain('current gear is better');
    expect(verdict.detail).toContain('400 DPS');
  });

  it('says when there was nothing to compare', () => {
    expect(getDropVerdict({ ...base, results: [result(0)] }).kind).toBe('none');
  });
});

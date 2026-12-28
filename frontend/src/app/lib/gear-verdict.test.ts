import { describe, expect, it } from 'vitest';
import type { TopGearResult } from './types';
import { getGearVerdict } from './gear-verdict';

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

// An error of 100 DPS puts the noise threshold for a difference at about 277 DPS.
const base = { baseDps: 100_000, dpsError: 100 };

describe('getGearVerdict', () => {
  it('names the item when one swap clears the margin of error', () => {
    const verdict = getGearVerdict({
      ...base,
      results: [result(2_000, ['Sunfire Ring']), result(0)],
    });
    expect(verdict.kind).toBe('change');
    expect(verdict.title).toBe('Equip Sunfire Ring');
    expect(verdict.delta).toBe(2_000);
    expect(verdict.percent).toBeCloseTo(2);
  });

  it('counts the items when several change', () => {
    const verdict = getGearVerdict({
      ...base,
      results: [result(2_000, ['A', 'B', 'C']), result(0)],
    });
    expect(verdict.title).toBe('Change 3 items');
  });

  it('does not count items that stay equipped', () => {
    const best = result(2_000, ['Kept', 'New']);
    best.items[0].is_kept = true;
    expect(getGearVerdict({ ...base, results: [best, result(0)] }).title).toBe('Equip New');
  });

  it('describes a win without gear changes as a setup change', () => {
    expect(getGearVerdict({ ...base, results: [result(2_000), result(0)] }).title).toBe(
      'Switch to the best setup'
    );
  });

  it('says a gain inside the margin of error is too close to call', () => {
    const verdict = getGearVerdict({ ...base, results: [result(200, ['A']), result(0)] });
    expect(verdict.kind).toBe('close');
    expect(verdict.title).toBe('Too close to call');
    expect(verdict.detail).toContain('margin of error');
  });

  it('keeps the current gear when every alternative is worse', () => {
    const verdict = getGearVerdict({
      ...base,
      results: [result(0), result(-900, ['A']), result(-400, ['B'])],
    });
    expect(verdict.kind).toBe('keep');
    expect(verdict.title).toBe('Keep your current gear');
    expect(verdict.detail).toContain('400 DPS');
  });

  it('says when there was nothing to compare', () => {
    expect(getGearVerdict({ ...base, results: [result(0)] }).kind).toBe('none');
  });

  it('talks about drops when the items are not owned yet', () => {
    const drops = { ...base, mode: 'drops' as const };
    expect(
      getGearVerdict({ ...drops, results: [result(2_000, ['Sunfire Ring']), result(0)] }).title
    ).toBe('Best drop: Sunfire Ring');
    expect(getGearVerdict({ ...drops, results: [result(0), result(-400, ['B'])] }).title).toBe(
      'No upgrades in these drops'
    );
  });
});

import { GROUP_DPS } from './dps-metric';
import { describe, expect, it } from 'vitest';
import { pluralize, summarizeBestGain, summarizeOutcome } from './result-summary';

describe('result summaries', () => {
  it('uses the singular for one', () => {
    expect(pluralize(1, 'encounter')).toBe('1 encounter');
    expect(pluralize(0, 'row')).toBe('0 rows');
    expect(pluralize(2, 'loss', 'losses')).toBe('2 losses');
  });

  it('says what a finished comparison means', () => {
    expect(summarizeOutcome({ simType: 'top_gear', upgrades: 0, downgrades: 1 })).toBe(
      'Current gear simmed highest'
    );
    expect(summarizeOutcome({ simType: 'top_gear', upgrades: 1, downgrades: 4 })).toBe(
      '1 of 5 combinations simmed higher'
    );
    expect(summarizeOutcome({ simType: 'top_gear', upgrades: 2, downgrades: 0 })).toBe(
      '2 of 2 combinations simmed higher'
    );
    expect(summarizeOutcome({ simType: 'droptimizer', upgrades: 3, downgrades: 9 })).toBe(
      '3 of 12 drops simmed higher'
    );
    expect(summarizeOutcome({ simType: 'droptimizer', upgrades: 0, downgrades: 9 })).toBe(
      'No drop simmed higher'
    );
    expect(summarizeOutcome({ simType: 'top_gear', upgrades: 0, downgrades: 0 })).toBe('');
  });

  it('says how much the best alternative gains', () => {
    const best = { dps: 120180, base_dps: 116742, base_dps_error: 32 };
    expect(summarizeBestGain(best, 'top_gear')).toEqual({
      kind: 'gain',
      percent: '+2.9%',
      label: 'best set',
    });
    expect(summarizeBestGain(best, 'droptimizer').label).toBe('best drop');
    expect(summarizeBestGain(best, 'trinket_tier_heatmap').label).toBe('best option');
  });

  it('does not call a lead inside the margin of error a gain', () => {
    const best = { dps: 100030, base_dps: 100000, base_dps_error: 50 };
    expect(summarizeBestGain(best).label).toBe('Too close to call');
    expect(summarizeBestGain({ ...best, base_dps_error: 5 })).toMatchObject({ percent: '+0.03%' });
  });

  it('shows group DPS gains with two decimals, like the results page', () => {
    const best = { dps: 100140, base_dps: 100000 };
    expect(summarizeBestGain(best, 'top_gear', GROUP_DPS)).toMatchObject({ percent: '+0.14%' });
  });

  it('keeps the current gear when nothing is ahead', () => {
    expect(summarizeBestGain({ dps: 990, base_dps: 1000 }).label).toBe('Current gear is best');
    expect(summarizeBestGain({ dps: 1000, base_dps: 1000 }).kind).toBe('keep');
  });
});

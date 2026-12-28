import { describe, expect, it } from 'vitest';
import { pluralize, summarizeOutcome } from './result-summary';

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
});

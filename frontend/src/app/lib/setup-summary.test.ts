import { describe, expect, it } from 'vitest';
import { summarizeConsumables, summarizeFight } from './setup-summary';

describe('setup summaries', () => {
  it('describes a fight by style, length and bosses', () => {
    expect(summarizeFight({ fightStyle: 'Patchwerk', fightLength: 300, targetCount: 1 })).toBe(
      'Patchwerk, 5:00, 1 boss'
    );
    expect(summarizeFight({ fightStyle: 'Patchwerk', fightLength: 90, targetCount: 3 })).toBe(
      'Patchwerk, 1:30, 3 bosses'
    );
  });

  it('leaves out settings the fight style ignores', () => {
    expect(summarizeFight({ fightStyle: 'DungeonSlice', fightLength: 300, targetCount: 1 })).toBe(
      'Dungeon Slice'
    );
  });

  it('describes only the added fights when there are any, because the sim runs just those', () => {
    expect(
      summarizeFight({ fightStyle: 'Patchwerk', fightLength: 300, targetCount: 1, scenarios: 2 })
    ).toBe('2 fights');
  });

  it('counts consumables and raid buffs', () => {
    expect(summarizeConsumables(5, 11)).toBe('5 consumables, 11 buffs');
    expect(summarizeConsumables(1, 1)).toBe('1 consumable, 1 buff');
    expect(summarizeConsumables(0, 0)).toBe('No consumables, no buffs');
  });
});

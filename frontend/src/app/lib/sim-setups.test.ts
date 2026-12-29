import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimContextType } from '../components/SimContext';
import { getAllAppDefaultOptions } from './default-options';
import { ROTATION_OPTIONS } from './rotation';
import {
  MAX_SIMC_TEXT_LENGTH,
  readCurrentValues,
  resolveSetup,
  sameValues,
  SETUP_FIELDS,
  type SetupEnv,
  type SetupValues,
  unsavableLabels,
  writeValues,
} from './sim-setups';

const ROUTE = 'fight_style=DungeonRoute\ndungeon_route="Test Route"\ndungeon="Test Dungeon"';

function env(overrides: Partial<SetupEnv> = {}): SetupEnv {
  return {
    defaults: getAllAppDefaultOptions(),
    consumables: {
      flasks: ['new_flask_2'],
      foods: ['new_food'],
      potions: ['new_potion_2'],
      augments: ['new_rune'],
      tempEnchants: ['main_hand:new_oil_2'],
    },
    exportHasRoute: false,
    maxScenarios: 10,
    ...overrides,
  };
}

function defaults(): SetupValues {
  return resolveSetup({}, env()).values;
}

beforeEach(() => localStorage.clear());

describe('resolveSetup', () => {
  it('returns a current setup unchanged and says nothing', () => {
    const saved = {
      ...defaults(),
      fightStyle: 'HeavyMovement',
      targetCount: 3,
      consumableFlask: 'new_flask_2',
      raidBuffBloodlust: false,
      customApl: 'actions=/x',
      scenarios: [{ fightStyle: 'Patchwerk', targetCount: 2, fightLength: 120 }],
    };
    expect(resolveSetup(saved, env())).toEqual({ values: saved, notices: [] });
  });

  it('replaces items from an old season and names them', () => {
    const saved = {
      consumableFlask: 'flask_of_old_times_3',
      consumableTemporaryEnchant: 'main_hand:old_oil_1',
      fightStyle: 'OldStyle',
    };
    const before = structuredClone(saved);
    const { values, notices } = resolveSetup(saved, env());
    expect(values).toMatchObject({
      consumableFlask: '',
      consumableTemporaryEnchant: '',
      fightStyle: 'Patchwerk',
    });
    expect(notices).toEqual([
      'Fight style: Old Style is no longer available. Using the default (Patchwerk).',
      'Flask: Flask Of Old Times is no longer available. Using the default (none).',
      'Weapon enchant: Old Oil is no longer available. Using the default (none).',
    ]);
    expect(saved).toEqual(before);
  });

  it('uses the default item, unless that one is gone too', () => {
    const withDefault = (flask: string) =>
      env({ defaults: { ...getAllAppDefaultOptions(), 'consumable.flask': flask } });
    const saved = { consumableFlask: 'gone' };
    expect(resolveSetup(saved, withDefault('new_flask_2')).values.consumableFlask).toBe(
      'new_flask_2'
    );
    expect(resolveSetup(saved, withDefault('also_gone')).values.consumableFlask).toBe('');
  });

  it.each([null, []])('keeps saved items when the list is %j', (flasks) => {
    const result = resolveSetup(
      { consumableFlask: 'old_flask' },
      env({ consumables: { ...env().consumables, flasks } })
    );
    expect(result.values.consumableFlask).toBe('old_flask');
    expect(result.notices).toEqual([]);
  });

  it('falls back quietly for a missing field and with a note for a broken one', () => {
    const { values, notices } = resolveSetup({ fightLength: 'long' }, env());
    expect(values).toEqual(defaults());
    expect(notices).toEqual(['Fight length could not be read. Using the default.']);
  });

  it('ignores unknown fields', () => {
    const { values, notices } = resolveSetup({ futureSetting: 'x' }, env());
    expect(values).not.toHaveProperty('futureSetting');
    expect(notices).toEqual([]);
  });

  it('keeps a dungeon route that is saved with the setup', () => {
    const { values, notices } = resolveSetup(
      { fightStyle: 'DungeonRoute', simcFooter: ROUTE },
      env()
    );
    expect(values).toMatchObject({ fightStyle: 'DungeonRoute', simcFooter: ROUTE });
    expect(notices).toEqual([]);
  });

  it('leaves Dungeon Route when there is no route', () => {
    const { values, notices } = resolveSetup({ fightStyle: 'DungeonRoute' }, env());
    expect(values.fightStyle).toBe('Patchwerk');
    expect(notices).toEqual(['This setup has no dungeon route to run. Using Patchwerk.']);
  });

  it('leaves out scenarios that cannot run', () => {
    const scenario = (fightStyle: unknown) => ({ fightStyle, targetCount: 1, fightLength: 300 });
    const { values, notices } = resolveSetup(
      {
        scenarios: [
          scenario('Patchwerk'),
          scenario('OldStyle'),
          scenario(4),
          null,
          scenario('CleaveAdd'),
        ],
      },
      env({ maxScenarios: 1 })
    );
    expect(values.scenarios).toEqual([scenario('Patchwerk')]);
    expect(notices).toEqual([
      'Scenarios with a fight style that cannot be used now were left out: Old Style. This server runs at most 1 at once, so the last ones were left out.',
    ]);
  });
});

describe('rotation', () => {
  it('keeps every current choice without a notice', () => {
    for (const { value } of ROTATION_OPTIONS) {
      const { values, notices } = resolveSetup({ rotation: value }, env());
      expect(values.rotation).toBe(value);
      expect(notices).toEqual([]);
    }
  });

  it('names the rotation used when a saved one is gone', () => {
    const { values, notices } = resolveSetup({ rotation: 'old_helper' }, env());
    expect(values.rotation).toBe('');
    expect(notices).toEqual([
      expect.stringMatching(/^Rotation: .*no longer available\. Using Best rotation\.$/),
    ]);
  });
});

describe('fields', () => {
  it('has a working setter in the context for every field', () => {
    const ctx: Record<string, unknown> = { scenarios: [] };
    for (const { key } of SETUP_FIELDS) {
      ctx[`set${key[0].toUpperCase()}${key.slice(1)}`] = vi.fn((value) => (ctx[key] = value));
    }
    const values: SetupValues = {
      ...defaults(),
      consumableFood: 'new_food',
      scenarios: [{ fightStyle: 'CleaveAdd', targetCount: 2, fightLength: 60 }],
    };
    writeValues(ctx as unknown as SimContextType, values);
    expect(sameValues(readCurrentValues(ctx as unknown as SimContextType), values)).toBe(true);
  });

  it('never saves the character or gear', () => {
    const keys = SETUP_FIELDS.map((field) => field.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of ['simcInput', 'selectedTalent', 'talentBuilds']) {
      expect(keys).not.toContain(key);
    }
  });

  it('names text that is too long to save', () => {
    const values = { ...defaults(), customApl: 'x'.repeat(MAX_SIMC_TEXT_LENGTH + 1) };
    expect(unsavableLabels(values)).toEqual(['Custom APL']);
    expect(unsavableLabels(defaults())).toEqual([]);
  });
});

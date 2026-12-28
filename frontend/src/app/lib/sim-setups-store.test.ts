import { beforeEach, describe, expect, it } from 'vitest';
import { switchBrowserUserScope } from './api';
import {
  addSimSetup,
  deleteSimSetup,
  exportSimSetup,
  loadSimSetups,
  MAX_IMPORT_LENGTH,
  MAX_SETUPS,
  overwriteSimSetup,
  parseSimSetupImport,
  renameSimSetup,
  SIM_SETUPS_STORAGE_KEY,
} from './sim-setups-store';

const stored = () => JSON.parse(localStorage.getItem(SIM_SETUPS_STORAGE_KEY) || 'null');
const store = (value: unknown) =>
  localStorage.setItem(SIM_SETUPS_STORAGE_KEY, JSON.stringify(value));
const exported = (values: unknown, name: unknown = 'Raid') =>
  JSON.stringify({ type: 'whylowdps-sim-setup', version: 1, name, values });

beforeEach(() => localStorage.clear());

describe('stored setups', () => {
  it('adds, renames and deletes', () => {
    const added = addSimSetup('Raid', { targetCount: 1 }, { activate: true });
    const id = added.setups[0].id;
    expect(added.activeId).toBe(id);
    expect(addSimSetup('raid', {}, { activate: false }).setups[1].name).toBe('raid (2)');
    expect(renameSimSetup(id, ' Boss\u202e ').setups[0].name).toBe('Boss');
    const left = deleteSimSetup(id);
    expect(left.setups).toHaveLength(1);
    expect(left.activeId).toBeNull();
    expect(loadSimSetups()).toEqual(left);
  });

  it('keeps data from newer versions when saving', () => {
    store({
      version: 7,
      activeId: 'a',
      sharing: true,
      setups: [{ id: 'a', name: 'Raid', color: 'red', values: { targetCount: 1, future: [1] } }],
    });
    overwriteSimSetup('a', { targetCount: 4 });
    expect(stored()).toEqual({
      version: 7,
      activeId: 'a',
      sharing: true,
      setups: [{ id: 'a', name: 'Raid', color: 'red', values: { targetCount: 4, future: [1] } }],
    });
  });

  it('skips broken entries without losing them', () => {
    const broken = [null, 4, { id: 'x' }, { id: 'a', name: 'Copy', values: {} }];
    store({ version: 1, setups: [{ id: 'a', name: 'Raid', values: {} }, ...broken] });
    expect(loadSimSetups().setups.map((setup) => setup.name)).toEqual(['Raid']);
    addSimSetup('Keys', {}, { activate: false });
    expect(stored().setups.slice(1, 5)).toEqual(broken);
  });

  it.each(['{oops', '[]', 'null', '{"setups":4}'])('survives broken storage: %s', (text) => {
    localStorage.setItem(SIM_SETUPS_STORAGE_KEY, text);
    expect(loadSimSetups()).toEqual({ setups: [], activeId: null });
    expect(addSimSetup('Raid', {}, { activate: false }).setups).toHaveLength(1);
    expect(localStorage.getItem('whylowdps_sim_setups_unreadable')).toBe(text);
  });

  it('stops at the limit', () => {
    store({
      version: 1,
      setups: Array.from({ length: MAX_SETUPS }, (_, i) => ({
        id: `${i}`,
        name: `${i}`,
        values: {},
      })),
    });
    expect(() => addSimSetup('More', {}, { activate: false })).toThrow(/up to 50/);
  });

  it('keeps each user their own setups', async () => {
    await switchBrowserUserScope('one');
    addSimSetup('Raid', {}, { activate: true });
    await switchBrowserUserScope('two');
    expect(loadSimSetups().setups).toEqual([]);
    await switchBrowserUserScope('one');
    expect(loadSimSetups().setups).toHaveLength(1);
  });
});

describe('import', () => {
  it('reads what export wrote, without ids', () => {
    const values = { targetCount: 2, consumableFlask: 'some_flask_2', rotationNew: 'assisted' };
    const { setups } = addSimSetup('Raid', values, { activate: true });
    const text = exportSimSetup(setups[0]);
    expect(text).not.toContain(setups[0].id);
    expect(parseSimSetupImport(text)).toEqual({ name: 'Raid', values, simcText: [], skipped: 0 });
  });

  it('reports SimC text', () => {
    const result = parseSimSetupImport(exported({ customApl: 'input=x', simcHeader: ' ' }));
    expect(result.simcText).toEqual([{ key: 'customApl', label: 'Custom APL', text: 'input=x' }]);
  });

  it('drops values that are wrong or could hide SimC text', () => {
    const result = parseSimSetupImport(
      exported({
        targetCount: '4',
        consumableFlask: 'x\nhtml=y',
        futureText: 'html=x',
        futureObject: {},
        futureFlag: true,
      })
    );
    expect(result.values).toEqual({ futureFlag: true });
    expect(result.skipped).toBe(4);
  });

  it('cleans the name', () => {
    expect(parseSimSetupImport(exported({}, 5)).name).toBe('Imported setup');
    expect(parseSimSetupImport(exported({}, 'x'.repeat(500))).name).toHaveLength(60);
  });

  it.each(['', 'hello', '[]', '{}', exported([]), '{"type":"other","values":{}}'])(
    'rejects %s',
    (text) => expect(() => parseSimSetupImport(text)).toThrow(/not a sim setup/)
  );

  it('rejects text that is too long', () => {
    expect(() => parseSimSetupImport(' '.repeat(MAX_IMPORT_LENGTH + 1))).toThrow(/too long/);
  });
});

import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countTraitSetups,
  parseExpansionTraits,
  readUsedTraits,
  usableTraitChoices,
  useExpansionTraits,
} from './expansion-traits';

const RAW = {
  available: true,
  name: 'Test Folio',
  in_export: true,
  nodes: [
    {
      id: 1,
      equipped_entry_id: 11,
      entries: [
        { id: 11, name: 'Fire', icon: 'a' },
        { id: 12, name: 'Orbs' },
        { id: 13, name: '' },
      ],
    },
    { id: 2, equipped_entry_id: null, entries: [{ id: 21 }, { id: 22 }] },
    { id: 3, equipped_entry_id: 31, entries: [{ id: 31 }, { id: 32 }] },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('expansion traits', () => {
  it('reads the choices', () => {
    const traits = parseExpansionTraits(RAW);
    expect(traits?.nodes).toHaveLength(3);
    expect(traits?.nodes[0].entries[2].name).toBe('Choice 13');
    expect(traits?.nodes[1].equippedEntryId).toBeNull();
  });

  it('gives nothing for missing, removed or malformed data', () => {
    for (const raw of [
      null,
      'x',
      [],
      {},
      { available: false },
      { ...RAW, nodes: 'x' },
      { ...RAW, nodes: [null, { id: 1 }, { id: 2, entries: [{ id: 3 }] }] },
      { ...RAW, name: 5 },
    ]) {
      expect(parseExpansionTraits(raw)).toBeNull();
    }
  });

  it('ignores ticks that are stale, equipped or locked', () => {
    const traits = parseExpansionTraits(RAW);
    expect(usableTraitChoices(traits, [99999, 11, 21, 12])).toEqual([12]);
    expect(usableTraitChoices(null, [12])).toEqual([]);
    expect(countTraitSetups(traits, [99999, 21])).toBe(1);
    expect(countTraitSetups(traits, [12, 13, 32])).toBe(6);
  });

  it('reads stored choices by name and skips broken ones', () => {
    expect(
      readUsedTraits({ name: 'Old Power', choices: [{ name: 'Gone Rune', changed: true }, 3] })
    ).toEqual({ name: 'Old Power', choices: [{ name: 'Gone Rune', icon: '', changed: true }] });
    expect(readUsedTraits(undefined)).toBeNull();
    expect(readUsedTraits({ choices: [] })).toBeNull();
  });

  it('loads the choices, and stays empty when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => RAW }));
    const loaded = renderHook(() => useExpansionTraits('mage="Tester"'));
    await waitFor(() => expect(loaded.result.current?.name).toBe('Test Folio'));

    const failing = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', failing);
    const failed = renderHook(() => useExpansionTraits('mage="Other"'));
    await waitFor(() => expect(failing).toHaveBeenCalled());
    expect(failed.result.current).toBeNull();
  });
});

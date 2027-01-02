import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { indexTrinketSources, useTrinketSources } from './useTrinketSources';

afterEach(() => vi.unstubAllGlobals());

it('prefers the place where a trinket drops this season', () => {
  const old = { item_id: 7, instance_name: 'Blackrock Foundry', current_season: false };
  const now = { item_id: 7, instance_name: 'Ruby Life Pools', current_season: true };
  expect(indexTrinketSources([old, now])[7].instance_name).toBe('Ruby Life Pools');
  expect(indexTrinketSources([now, old])[7].instance_name).toBe('Ruby Life Pools');
});

it('names the Delves, Prey and PvP season a trinket comes from', async () => {
  // Like the real feed: no source type, and both seasons are marked as current.
  const pool = (id: number, type: string, name: string, items: number[]) => ({
    instance: { id, type, name, encounters: [{ id, name }] },
    drops: items.map((item_id) => ({
      item_id,
      source_type: '',
      instance_id: id,
      instance_name: '',
      encounter: name,
      current_season: true,
    })),
  });
  const pools = [
    pool(-92, 'delve-mid1', 'Delves Season 1', [1, 2]),
    pool(-98, 'delve-mid2', 'Delves Season 2', [2]),
    pool(-99, 'prey-mid2', 'Prey Season 2', [3]),
    pool(-95, 'pvp-conquest', 'PVP Season 2 (Conquest)', [4]),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/api/instances/type/')) {
        const found = pools.find(({ instance }) => url.includes(`/type/${instance.type}/`));
        return new Response(JSON.stringify({ Trinket: found?.drops ?? [] }));
      }
      if (url.includes('/api/game-context')) {
        return new Response(JSON.stringify({ pools: { delves: -98, prey: -99, pvp: -95 } }));
      }
      return new Response(JSON.stringify(pools.map(({ instance }) => instance)));
    })
  );

  const { result } = renderHook(() => useTrinketSources('Monk', true));
  await waitFor(() => expect(Object.keys(result.current.sources)).toHaveLength(4));
  const names = Object.values(result.current.sources).map((source) => source.encounter);
  expect(names).toEqual([
    'Delves Season 1',
    'Delves Season 2',
    'Prey Season 2',
    'PVP Season 2 (Conquest)',
  ]);
});

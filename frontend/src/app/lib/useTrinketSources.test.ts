import { expect, it } from 'vitest';
import { indexTrinketSources } from './useTrinketSources';

it('prefers the place where a trinket drops this season', () => {
  const old = { item_id: 7, instance_name: 'Blackrock Foundry', current_season: false };
  const now = { item_id: 7, instance_name: 'Ruby Life Pools', current_season: true };
  expect(indexTrinketSources([old, now])[7].instance_name).toBe('Ruby Life Pools');
  expect(indexTrinketSources([now, old])[7].instance_name).toBe('Ruby Life Pools');
});

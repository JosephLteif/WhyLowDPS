import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => {} }));
vi.mock('../lib/useItemInfo', async (load) => ({
  ...(await load<typeof import('../lib/useItemInfo')>()),
  useItemInfo: () => ({}),
}));

import BestSetChanges from './BestSetChanges';

const noItem = { bonus_ids: [], enchant_id: 0, gem_id: 0 };

describe('BestSetChanges', () => {
  it('lists talents and traits next to items, and an off hand that comes off', () => {
    render(
      <BestSetChanges
        id="changes"
        onClose={() => {}}
        best={{
          dps: 1030,
          base_dps: 1000,
          talent_build: 'Dungeon',
          expansion_traits: 'Fire',
          changes: [
            { ...noItem, slot: 'main_hand', item_id: 3, name: 'Staff', ilevel: 300 },
            {
              ...noItem,
              slot: 'off_hand',
              item_id: 0,
              name: '',
              ilevel: 0,
              replaces: { name: 'Shield', ilevel: 281 },
            },
          ],
        }}
      />
    );

    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual([
      'DungeonTalents',
      'FireTraits',
      'Staff300Main Hand',
      'Nothing equippedOff Hand',
    ]);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});

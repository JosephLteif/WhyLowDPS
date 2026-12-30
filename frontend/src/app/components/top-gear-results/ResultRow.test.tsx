import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ResultItem, TopGearResult } from '../../lib/types';
import type { EnchantInfo, GemInfo } from '../../lib/useItemInfo';
import ResultRow from './ResultRow';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../lib/useGameContext', () => ({
  useGameContext: () => null,
  useItemBoosts: () => [],
}));

const item = (fields: Partial<ResultItem>): ResultItem =>
  ({ slot: 'chest', item_id: 7, name: 'Primordial Robe', ilevel: 311, ...fields }) as ResultItem;
const drop = item({
  upgrade: 'Hero 3/6',
  encounter: "Rav'i",
  instance_name: 'Altar of Fangs',
  source_type: 'dungeon',
});
const worn = item({ item_id: 1, name: 'Old Robe', ilevel: 298, upgrade: 'Hero 1/6' });

function show(
  result: Partial<TopGearResult>,
  props: Partial<ComponentProps<typeof ResultRow>> = {}
) {
  return render(
    <ResultRow
      result={{ name: 'Combo 2', dps: 102_000, delta: 2_000, items: [drop], ...result }}
      rank={1}
      baseDps={100_000}
      dpsError={100}
      equippedGear={{ chest: worn }}
      baseAvgIlevel={290}
      isBest={false}
      itemInfoMap={{}}
      enchantInfoMap={{}}
      gemInfoMap={{}}
      {...props}
    />
  ).container;
}

describe('ResultRow', () => {
  it('names the item first, then its slot, level, dungeon and boss', () => {
    const row = show({});
    expect(row).toHaveTextContent("Primordial RobeChestiLvl 311+13Hero 3/6Altar of FangsRav'i");
    expect(row).not.toHaveTextContent('dungeon');
  });

  it('leaves the boss out for Mythic+, but never for raids', () => {
    expect(show({}, { hideDungeonBosses: true })).not.toHaveTextContent("Rav'i");
    const raid = show(
      { items: [{ ...drop, source_type: 'raid', instance_name: 'The Voidspire' }] },
      { hideDungeonBosses: true }
    );
    expect(raid).toHaveTextContent("The VoidspireRav'i");
  });

  it('shows the step before it only for an upgrade of the item you wear', () => {
    const row = show({ items: [item({ item_id: 1, upgrade: 'Hero 3/6', upgrade_levels: 2 })] });
    expect(row).toHaveTextContent('iLvl 311+13Hero 1/6 -> Hero 3/6+2 upgrades');
  });

  it('shows how much lower a downgrade is', () => {
    expect(show({ items: [item({ ilevel: 285 })] })).toHaveTextContent('iLvl 285-13');
  });

  it('puts gems and enchants on a line of their own', () => {
    show(
      { items: [{ ...drop, enchant_id: 5, gem_id: 6 }] },
      {
        enchantInfoMap: { 5: { enchant_id: 5, name: 'Worldsoul', icon: 'x' } as EnchantInfo },
        gemInfoMap: { 6: { gem_id: 6, name: 'Garnet', icon: 'x' } as GemInfo },
      }
    );
    const extras = screen.getByText('Garnet').parentElement!.parentElement!;
    expect(extras).toHaveTextContent('GarnetWorldsoul');
    expect(extras).not.toHaveTextContent('iLvl');
  });

  it('toggles the wishlist without selecting the row', () => {
    const onSelect = vi.fn();
    const onAddToWishlist = vi.fn();
    show({}, { onSelect, onAddToWishlist, isWishlisted: true });
    fireEvent.click(screen.getByRole('button', { name: 'Remove from wishlist' }));
    expect(onAddToWishlist).toHaveBeenCalledOnce();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows current gear as a divider that can still be selected', () => {
    const onSelect = vi.fn();
    const row = show(
      { name: 'Currently Equipped', dps: 100_000, delta: 0, items: [{ ...worn, is_kept: true }] },
      { onSelect, onAddToWishlist: vi.fn() }
    );
    expect(row).toHaveTextContent('1Current gear100,000 DPS');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Current gear'));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});

import { render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type GearItem, GearSlotRow } from './GearOverview';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../lib/useGameContext', () => ({
  useGameContext: () => null,
  useItemBoosts: () => [],
}));

const worn: GearItem = {
  slot: 'chest',
  item_id: 1,
  name: 'Old Robe',
  ilevel: 298,
  upgrade: 'Hero 1/6',
};
const drop: GearItem = {
  slot: 'chest',
  item_id: 7,
  name: 'Primordial Robe',
  ilevel: 311,
  upgrade: 'Hero 3/6',
  source_type: 'dungeon',
  instance_name: 'Altar of Fangs',
  encounter: "Rav'i",
  enchant_id: 5,
};

function show(item: GearItem, props: Partial<ComponentProps<typeof GearSlotRow>> = {}) {
  return render(
    <GearSlotRow
      slot="chest"
      item={item}
      equippedItem={worn}
      comparisonMode="result"
      itemInfoMap={{}}
      enchantInfoMap={{ 5: { enchant_id: 5, name: 'Worldsoul', icon: 'x' } as never }}
      gemInfoMap={{}}
      enchantAvailabilityBySlot={{}}
      embellishmentOptionsByItemId={{}}
      extraEffectsByKey={{}}
      sourceInstances={[]}
      {...props}
    />
  ).container;
}

describe('GearSlotRow', () => {
  it('reads like a ranking row: name, level, track, place, boss, then the enchant', () => {
    expect(show(drop, { isUpgrade: true })).toHaveTextContent(
      "Primordial RobeiLvl 311+13Hero 3/6Altar of FangsRav'iWorldsoul"
    );
  });

  it('leaves the boss out for Mythic+', () => {
    expect(show(drop, { hideDungeonBosses: true })).not.toHaveTextContent("Rav'i");
  });

  it('shows the step before it only for an upgrade of the item you wear', () => {
    expect(show({ ...worn, ilevel: 311, upgrade: 'Hero 3/6' })).toHaveTextContent(
      'iLvl 311+13Hero 1/6 -> Hero 3/6'
    );
  });

  it('shows no difference or place for an item you keep', () => {
    const kept = { ...worn, instance_name: 'Altar of Fangs' };
    expect(show(kept)).toHaveTextContent(/^Old RobeiLvl 298Hero 1\/6$/);
  });
});

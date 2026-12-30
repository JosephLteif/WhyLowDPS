import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import TopGearItemContextMenu from './TopGearItemContextMenu';

type Props = ComponentProps<typeof TopGearItemContextMenu>;
const option = (name: string, level: number, itemLevel: number) => ({
  bonus_id: itemLevel,
  level,
  max: 6,
  name,
  fullName: `${name} ${level}/6`,
  itemLevel,
});

function openMenu(props: Partial<Props> = {}) {
  const all = {
    item: { uid: 'a', name: 'Eye', bonus_ids: [298], origin: 'bags' } as unknown as Props['item'],
    x: 0,
    y: 0,
    canAddEnchant: true,
    canAddGem: false,
    otherTierOptions: [
      option('Champion', 2, 295),
      option('Champion', 3, 298),
      option('Hero', 1, 305),
    ],
    loadingOtherTierOptions: false,
    upgradeOptions: [],
    upgradeCurrencies: {},
    loadingUpgrades: false,
    onClose: vi.fn(),
    onLoadUpgradeOptions: vi.fn(),
    onLoadOtherTierOptions: vi.fn(),
    onUpgradeSelect: vi.fn(),
    onApplyOtherTier: vi.fn(),
    onCatalystConvert: vi.fn(),
    onOptimize: vi.fn(),
    onSetOrigin: vi.fn(),
    onSetWishlist: vi.fn(),
    boost: null,
    onSetBoost: vi.fn(),
    ...props,
  };
  render(<TopGearItemContextMenu {...all} />);
  return all;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('TopGearItemContextMenu', () => {
  it('marks the current track and level, and applies another one', () => {
    const props = openMenu();
    press('Set track / iLvl');
    expect(screen.getByRole('button', { name: 'Champion' })).toHaveAttribute(
      'aria-current',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Hero' })).toHaveAttribute('aria-current', 'false');

    press('Champion');
    expect(screen.getByRole('button', { name: /Champion 3\/6/ })).toHaveAttribute(
      'aria-current',
      'true'
    );
    press(/Champion 2\/6/);
    expect(props.onApplyOtherTier).toHaveBeenCalledWith(props.item, props.otherTierOptions[0]);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('goes straight to the enchants', () => {
    const props = openMenu();
    press('Choose enchant');
    expect(props.onOptimize).toHaveBeenCalledWith(props.item);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('sets where an item comes from', () => {
    const props = openMenu();
    press('Source and tags');
    press('Set origin');
    expect(screen.getByRole('button', { name: 'Bags' })).toBeDisabled();
    press('Vault');
    expect(props.onSetOrigin).toHaveBeenCalledWith(props.item, 'vault');
  });

  it('moves focus into a submenu for the keyboard, not for the mouse', () => {
    openMenu();
    expect(screen.getByRole('group', { name: 'Item actions: Eye' })).toHaveFocus();
    const track = screen.getByRole('button', { name: 'Set track / iLvl' });
    track.focus();
    fireEvent.mouseEnter(track);
    expect(track).toHaveFocus();
    // A click without a pointer, as Enter makes.
    fireEvent.click(track, { detail: 0 });
    press('Champion');
    expect(screen.getByRole('button', { name: /Champion 2\/6/ })).toHaveFocus();
  });

  it('closes with Escape', () => {
    const props = openMenu();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalled();
  });
});

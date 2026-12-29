import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { WishlistItem } from '../lib/wishlist';
import { wishlistSlotLabel } from '../lib/gear-utils';
import WishlistRow from './WishlistRow';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const entry = {
  item_id: 7,
  name: 'Primordial Robe',
  icon: 'robe',
  ilevel: 311,
  source_type: 'dungeon',
  instance_name: 'Altar of Fangs',
  instance_id: 1322,
  encounter: "Rav'i",
} as WishlistItem;

function show(props: Partial<ComponentProps<typeof WishlistRow>> = {}) {
  const handlers = { onToggle: vi.fn(), onRemove: vi.fn() };
  render(
    <ul>
      <WishlistRow
        entry={entry}
        status={{ status: 'to_obtain' }}
        instances={[]}
        slotName="Chest"
        {...handlers}
        {...props}
      />
    </ul>
  );
  return { ...handlers, row: screen.getByRole('listitem') };
}

describe('WishlistRow', () => {
  it('reads like a ranking row', () => {
    expect(show().row).toHaveTextContent("Primordial RobeChestiLvl 311Altar of FangsRav'i");
  });

  it('leaves the place out when the heading names it', () => {
    expect(show({ heading: 'Altar of Fangs' }).row).toHaveTextContent(
      "Primordial RobeChestiLvl 311Rav'i"
    );
  });

  it('does not repeat a heading that is not a place', () => {
    const crafted = { ...entry, source_type: 'Crafted', instance_name: '', encounter: '' };
    expect(show({ entry: crafted, heading: 'Crafted' }).row).not.toHaveTextContent('Crafted');
  });

  it('completes and reopens an item with its checkbox', () => {
    const { onToggle } = show();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Primordial Robe is complete' }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('locks the checkbox of an item found in your gear', () => {
    show({ status: { status: 'complete' } });
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  it('opens the page of the dungeon', () => {
    const instances = [{ id: 1322, name: 'Altar of Fangs' }] as never;
    show({ instances });
    fireEvent.click(screen.getByRole('button', { name: 'Altar of Fangs' }));
    expect(push).toHaveBeenCalledWith('/dungeons/?id=1322');
  });

  it('removes the item', () => {
    const { onRemove } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Primordial Robe from wishlist' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });
});

describe('wishlistSlotLabel', () => {
  it('keeps an off-hand weapon in the off hand', () => {
    expect(wishlistSlotLabel({ wishlist_slot: 'off_hand', inventory_type: 13 })).toBe('Off Hand');
  });

  it('falls back to the inventory type and leaves out ring numbers', () => {
    expect(wishlistSlotLabel({ inventory_type: 13 })).toBe('Main Hand');
    expect(wishlistSlotLabel({ inventory_type: 11 })).toBe('Ring');
  });
});

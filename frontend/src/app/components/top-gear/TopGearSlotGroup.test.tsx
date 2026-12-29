import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ResolvedItem } from '../../lib/types';
import TopGearSlotGroup from './TopGearSlotGroup';

const item = (uid: string) =>
  ({
    uid,
    item_id: 0,
    name: uid,
    slot: 'neck',
    bonus_ids: [],
    gem_ids: [],
  }) as never as ResolvedItem;

function renderSlot(alternatives: ResolvedItem[], ticked = false, included = true) {
  const onToggleEquipped = vi.fn();
  const onToggleAll = vi.fn();
  const onAddClick = vi.fn();
  const onToggle = vi.fn();
  render(
    <TopGearSlotGroup
      {...({} as Parameters<typeof TopGearSlotGroup>[0])}
      label="Neck"
      slots={['neck']}
      equipped={[item('Worn')]}
      alternatives={alternatives}
      itemInfoMap={{}}
      onToggle={onToggle}
      onAddClick={onAddClick}
      onItemContextMenu={vi.fn()}
      itemDetails={() => []}
      isItemSelected={() => ticked}
      isEquippedIncluded={() => included}
      onToggleEquipped={onToggleEquipped}
      onToggleAll={onToggleAll}
      getWowheadUrl={() => ''}
      getWowheadData={() => ''}
    />
  );
  return { onToggleAll, onAddClick, onToggle, onToggleEquipped };
}

const selectAll = () => screen.queryByRole('button', { name: /Select all|Clear/ });

describe('TopGearSlotGroup', () => {
  it('starts with the equipped item ticked and lets you untick it', () => {
    const { onAddClick, onToggle, onToggleEquipped } = renderSlot([]);
    expect(screen.getByRole('img', { name: 'Equipped' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onToggleEquipped).toHaveBeenCalledOnce();
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add item: Neck' }));
    expect(onAddClick).toHaveBeenCalledWith('neck');
  });

  it('leaves out Select all when there is only one item to tick', () => {
    const { onToggle } = renderSlot([item('Bag')]);
    expect(selectAll()).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { checked: false }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it('switches between Select all and Clear', () => {
    const first = renderSlot([item('Bag'), item('Bank')]);
    expect(selectAll()).toHaveTextContent('Select all');
    fireEvent.click(selectAll()!);
    expect(first.onToggleAll).toHaveBeenCalledWith(false);
    cleanup();

    const second = renderSlot([item('Bag'), item('Bank')], true);
    expect(selectAll()).toHaveTextContent('Clear');
    fireEvent.click(selectAll()!);
    expect(second.onToggleAll).toHaveBeenCalledWith(true);
    cleanup();

    renderSlot([item('Bag'), item('Bank')], true, false);
    expect(selectAll()).toHaveTextContent('Select all');
  });

  it('does not tick an item when its menu is opened', () => {
    const { onToggle } = renderSlot([item('Bag')]);
    fireEvent.click(screen.getByRole('button', { name: 'Item actions: Bag' }));
    expect(onToggle).not.toHaveBeenCalled();
  });
});

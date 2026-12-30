import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { wowExpansions } from '../../lib/wow-season-content';
import AddItemInstanceSidebar from './AddItemInstanceSidebar';

const raid = (id: number, name: string, expansionName: string) => ({
  id,
  name,
  type: 'raid',
  expansion: wowExpansions.find((expansion) => expansion.name === expansionName)!.id,
});
const current = raid(900001, 'Current Raid', 'Midnight');
const legion = raid(900002, 'Legion Raid', 'Legion');
const classic = raid(900003, 'Classic Raid', 'Classic');

const sidebar = (instances: ReturnType<typeof raid>[], selectedInstance: number) => (
  <AddItemInstanceSidebar
    instances={instances}
    selectedInstance={selectedInstance}
    onSelect={vi.fn()}
    currentSeasonName="Midnight Season 1"
  />
);
const older = () => screen.queryByRole('button', { name: 'Older expansions' });

describe('AddItemInstanceSidebar', () => {
  it('folds older expansions into one section that opens on click', () => {
    render(sidebar([current, legion, classic], current.id));
    expect(screen.getByRole('button', { name: 'Current Raid' })).toBeInTheDocument();
    expect(older()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /^Legion/ })).not.toBeInTheDocument();

    fireEvent.click(older()!);
    expect(screen.getByRole('button', { name: /^Legion/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Classic/ })).toBeInTheDocument();
  });

  it('opens the older section when the chosen raid is in it', () => {
    render(sidebar([current, legion, classic], legion.id));
    expect(older()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Legion Raid' })).toBeInTheDocument();
  });

  it('shows older expansions directly when folding would not help', () => {
    const view = render(sidebar([legion, classic], legion.id));
    expect(older()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Classic/ })).toBeInTheDocument();

    view.rerender(sidebar([current, legion], current.id));
    expect(older()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Legion/ })).toBeInTheDocument();
  });

  it('groups older raids at the end of the phone menu', () => {
    render(sidebar([legion, current, classic], current.id));
    const group = within(screen.getByLabelText('Loot source')).getByRole('group', {
      name: 'Older expansions',
    });
    expect(
      within(group)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Legion Raid', 'Classic Raid']);
  });
});

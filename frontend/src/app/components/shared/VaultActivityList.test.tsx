import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VaultActivityList from './VaultActivityList';

const slot = () => screen.getByRole('button');

describe('vault activity tooltip', () => {
  it('lists only the dungeons you finished, best first', () => {
    render(
      <VaultActivityList
        kind="mythic"
        maxItems={8}
        items={[
          { id: 'a', dungeon: 'Halls of Valor', level: 10, timestamp: 2 },
          { id: 'b', dungeon: 'Murder Row', level: 12, timestamp: 1 },
        ]}
      >
        Slot 3
      </VaultActivityList>
    );
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.pointerEnter(slot());

    expect(screen.getByRole('tooltip')).toHaveTextContent('Best 2 runs this week');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Murder Row+12',
      'Halls of Valor+10',
    ]);
    expect(screen.queryByText(/not yet completed/i)).toBeNull();

    fireEvent.pointerLeave(slot());
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('says so when no dungeon was finished', () => {
    render(
      <VaultActivityList kind="mythic" items={[]}>
        Slot 1
      </VaultActivityList>
    );
    fireEvent.pointerEnter(slot());
    expect(screen.getByRole('tooltip')).toHaveTextContent('No dungeons finished this week.');
  });

  it('opens from the keyboard and closes with Escape', () => {
    render(
      <VaultActivityList
        kind="raid"
        items={[]}
        displayItems={[
          {
            key: 'x',
            raid: 'The Raid',
            boss: 'First Boss',
            timestamp: 1,
            difficulties: ['NORMAL', 'HEROIC'],
            killedThisWeek: true,
          },
        ]}
      >
        Slot 1
      </VaultActivityList>
    );
    fireEvent.keyDown(slot(), { key: 'Enter' });
    expect(screen.getByRole('tooltip')).toHaveTextContent(/First Boss\s*Heroic/);
    expect(screen.queryByText('Normal')).toBeNull();
    expect(slot()).toHaveAccessibleDescription(/killed this week/);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

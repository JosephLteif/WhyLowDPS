import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import MythicDungeonBests from './MythicDungeonBests';

const run = (
  dungeon: string,
  score: number | null,
  timed: boolean | null,
  level: number | null
) => ({
  dungeon,
  imageUrl: undefined,
  level,
  score,
  duration: level ? '30:00' : '-',
  timed,
});

describe('MythicDungeonBests', () => {
  it('lists the lowest rating first and colours the time', () => {
    render(
      <MythicDungeonBests
        seasonLoaded
        dungeons={[
          run('Strong', 385, true, 13),
          run('Weak', 316, false, 12),
          run('Not Run', null, null, null),
        ]}
      />
    );

    const names = screen.getAllByRole('rowheader').map((cell) => cell.textContent);
    expect(names).toEqual(['Not Run', 'Weak', 'Strong']);
    expect(screen.getByTitle('In time').parentElement).toHaveClass('text-emerald-400');
    expect(screen.getByTitle('Over time').parentElement).toHaveClass('text-red-400');
    expect(screen.queryByText('Result')).not.toBeInTheDocument();
  });
});

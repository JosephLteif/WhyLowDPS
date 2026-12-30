import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DungeonGrid from './DungeonGrid';
import type { Instance } from './types';

const instances = [
  { id: 1305, name: 'Sporefall', type: 'raid', encounters: [] },
  { id: 1308, name: "March on Quel'Danas", type: 'raid', encounters: [] },
] as Instance[];

describe('DungeonGrid', () => {
  it('marks only the selected tiles and reports clicks', () => {
    const onToggleValue = vi.fn();
    const onToggleAll = vi.fn();
    render(
      <DungeonGrid
        multi
        selectedValues={new Set(['1305'])}
        onToggleValue={onToggleValue}
        onToggleAll={onToggleAll}
        instances={instances}
        allKey="all"
        allLabel="All Raids"
      />
    );

    const pressed = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-pressed');
    expect(pressed('Sporefall')).toBe('true');
    expect(pressed("March on Quel'Danas")).toBe('false');
    expect(pressed('All Raids')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: "March on Quel'Danas" }));
    expect(onToggleValue).toHaveBeenCalledWith('1308');
    fireEvent.click(screen.getByRole('button', { name: 'All Raids' }));
    expect(onToggleAll).toHaveBeenCalledOnce();
  });
});

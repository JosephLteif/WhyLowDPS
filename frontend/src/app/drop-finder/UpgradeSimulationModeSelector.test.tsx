import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UpgradeSimulationModeSelector from './UpgradeSimulationModeSelector';

describe('UpgradeSimulationModeSelector', () => {
  it('shows the item level of every choice and reports the one picked', () => {
    const onChange = vi.fn();
    render(
      <UpgradeSimulationModeSelector
        value="current"
        onChange={onChange}
        current={{ label: 'Hero 3/6', ilvl: '311' }}
        highest={{ label: 'Hero 6/6', ilvl: '321' }}
      />
    );

    expect(screen.getByRole('group', { name: 'Item level to sim' })).toBeTruthy();
    const dropped = screen.getByRole<HTMLInputElement>('radio', { name: /As dropped.*ilvl 311/ });
    expect(dropped.checked).toBe(true);
    expect(screen.getByRole('radio', { name: /Both.*ilvl 311 and 321/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /Fully upgraded.*Hero 6\/6.*ilvl 321/ }));
    expect(onChange).toHaveBeenCalledWith('highest');
  });

  it('describes the choices when no drop is picked, as in Settings', () => {
    render(<UpgradeSimulationModeSelector value="both" onChange={vi.fn()} />);

    expect(screen.getByText('The level the item drops at')).toBeTruthy();
    expect(screen.queryByText(/ilvl/)).toBeNull();
  });
});

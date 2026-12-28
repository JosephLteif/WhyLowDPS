import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TopGearResult } from '../../lib/types';
import SelectedResultSummary from './SelectedResultSummary';

const show = (result: Partial<TopGearResult>, isTopResult = true) =>
  render(
    <SelectedResultSummary
      result={{ name: 'Combo 2', dps: 0, delta: 0, items: [], ...result }}
      baseDps={100_000}
      dpsError={100}
      isTopResult={isTopResult}
    />
  );

describe('SelectedResultSummary', () => {
  it('shows the difference, the margin and whether it is a clear gain', () => {
    show({ delta: 2_000 });
    expect(screen.getByText('+2,000 DPS (+2.0%)')).toBeInTheDocument();
    expect(screen.getByText('± 277')).toBeInTheDocument();
    expect(screen.getByText('Clear gain')).toBeInTheDocument();
    expect(screen.getByText('Best gear combination')).toBeInTheDocument();
  });

  it('names the item to equip', () => {
    const items = [
      { item_id: 7, name: 'Faded Breeches', slot: 'legs', is_kept: false },
      { item_id: 8, name: 'Kept Helm', slot: 'head', is_kept: true },
    ] as TopGearResult['items'];
    show({ delta: 2_000, items });
    expect(screen.getByText('Equip Faded Breeches')).toBeInTheDocument();
  });

  it('is less sure about a result with a larger error of its own', () => {
    show({ delta: 500, dps_error: 300 });
    expect(screen.getByText('Too close to call')).toBeInTheDocument();
    expect(screen.getByText('Your current gear is about as good')).toBeInTheDocument();
  });

  it('says when the equipped gear is selected', () => {
    show({ delta: 0 });
    expect(screen.getByText('Current gear')).toBeInTheDocument();
    expect(screen.getByText('Keep your current gear')).toBeInTheDocument();
    expect(screen.queryByText('± 277')).not.toBeInTheDocument();
  });

  it('names a selection that is not the top result', () => {
    show({ delta: -500 }, false);
    expect(screen.getByText('-500 DPS (-0.5%)')).toBeInTheDocument();
    expect(screen.getByText('Viewing: Combo 2')).toBeInTheDocument();
  });
});

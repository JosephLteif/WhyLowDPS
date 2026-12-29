import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TopGearResult } from '../../lib/types';
import { QUALITY_COLORS } from '../../lib/useItemInfo';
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
  it('shows a clear gain in green, without a label', () => {
    show({ delta: 2_000 });
    expect(screen.getByText('+2,000 DPS (+2.0%)')).toHaveClass('text-emerald-400');
    expect(screen.getByText('± 277')).toBeInTheDocument();
    expect(screen.queryByText('Clear gain')).not.toBeInTheDocument();
    expect(screen.getByText('Best gear combination')).toBeInTheDocument();
  });

  it('names the item to equip', () => {
    const items = [
      { item_id: 7, name: 'Faded Breeches', quality: 3, slot: 'legs', is_kept: false },
      { item_id: 8, name: 'Kept Helm', slot: 'head', is_kept: true },
    ] as TopGearResult['items'];
    show({ delta: 2_000, items });
    const link = screen.getByRole('link', { name: 'Faded Breeches' });
    expect(link).toHaveStyle({ color: QUALITY_COLORS[3] });
    expect(link).toHaveAttribute('href', 'https://www.wowhead.com/item=7');
    expect(link.parentElement).toHaveTextContent('Equip Faded Breeches');
  });

  it('names the trait choice to switch to when the gear stays the same', () => {
    const choices = [
      { name: 'Orbs', changed: true },
      { name: 'Crit', changed: false },
    ];
    show({ delta: 2_000, expansion_traits: { name: 'Test Folio', choices } });
    expect(screen.getByText('Switch to Orbs')).toBeInTheDocument();
  });

  it('names two items and counts more', () => {
    const items = [7, 8, 9].map((id) => ({ item_id: id, name: `Ring ${id}`, is_kept: false }));
    const { unmount } = show({ delta: 2_000, items: items.slice(0, 2) as TopGearResult['items'] });
    expect(screen.getByRole('link', { name: 'Ring 7' }).parentElement).toHaveTextContent(
      'Equip Ring 7 and Ring 8'
    );
    unmount();
    show({ delta: 2_000, items: items as TopGearResult['items'] });
    expect(screen.getByText('Equip these 3 items')).toBeInTheDocument();
  });

  it('is less sure about a result with a larger error of its own', () => {
    show({ delta: 500, dps_error: 300 });
    expect(screen.getByText('Too close to call')).toBeInTheDocument();
    expect(screen.getByText('+500 DPS (+0.5%)')).toHaveClass('text-white');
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
    expect(screen.getByText('-500 DPS (-0.5%)')).toHaveClass('text-red-400');
    expect(screen.getByText('Viewing: Combo 2')).toBeInTheDocument();
  });
});

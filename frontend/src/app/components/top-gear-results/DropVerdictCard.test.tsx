import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TopGearResult } from '../../lib/types';
import type { ItemInfo } from '../../lib/useItemInfo';
import DropVerdictCard from './DropVerdictCard';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const results = [
  {
    name: 'Combo 1',
    dps: 102_000,
    delta: 2_000,
    items: [{ slot: 'finger1', item_id: 7, ilevel: 300, is_kept: false }],
  },
  { name: 'Currently Equipped', dps: 100_000, delta: 0, items: [] },
] as unknown as TopGearResult[];

describe('DropVerdictCard', () => {
  it('leads with the best drop, how much it gains and how sure the sim is', () => {
    render(
      <DropVerdictCard
        playerName="Tester"
        playerClass="Frost Mage"
        results={results}
        baseDps={100_000}
        dpsError={100}
        itemInfo={{ 7: { name: 'Sunfire Ring', quality: 4 } as ItemInfo }}
      />
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Best drop: Sunfire Ring');
    expect(screen.getByText('+2,000')).toBeInTheDocument();
    expect(screen.getByText('+2.0%')).toBeInTheDocument();
    expect(screen.getByText('± 277 DPS')).toBeInTheDocument();
  });

  it('shows the current DPS instead of a gain when nothing beats it', () => {
    render(
      <DropVerdictCard
        playerName="Tester"
        playerClass="Frost Mage"
        results={[results[1], { ...results[0], delta: -500 }]}
        baseDps={100_000}
        dpsError={100}
      />
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'No upgrades in these drops'
    );
    expect(screen.getByText('100,000')).toBeInTheDocument();
    expect(screen.queryByText(/^[+-]500/)).not.toBeInTheDocument();
  });
});

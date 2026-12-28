import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ResultItem, TopGearResult } from '../lib/types';
import TopGearResults from './TopGearResults';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ lightMode: true }) }));
vi.mock('../lib/useGameContext', () => ({ useGameContext: () => null, useItemBoosts: () => [] }));
vi.mock('./GearOverview', () => ({ default: () => <p>gear overview</p> }));
vi.mock('./DropSourcePriority', () => ({ default: () => null }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  fetchJson: vi.fn().mockResolvedValue([]),
  fetchJsonCached: vi.fn().mockResolvedValue([]),
}));

const ring = (id: number, name: string, isKept = false): ResultItem =>
  ({ slot: 'finger1', item_id: id, ilevel: 300, name, is_kept: isKept }) as ResultItem;
const results: TopGearResult[] = [
  { name: 'Combo 2', dps: 102_000, delta: 2_000, dps_error: 100, items: [ring(7, 'Sunfire Ring')] },
  { name: 'Combo 3', dps: 100_500, delta: 500, dps_error: 300, items: [ring(8, 'Early Band')] },
  { name: 'Currently Equipped', dps: 100_000, delta: 0, items: [ring(1, 'Old Ring', true)] },
];

const show = (isDropSim: boolean) =>
  render(
    <TopGearResults
      playerName="Tester"
      playerClass="Frost Mage"
      baseDps={100_000}
      results={results}
      equippedGear={{ finger1: ring(1, 'Old Ring') }}
      dpsError={100}
      enableWishlistActions={isDropSim}
    />
  );

const sectionTitles = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

describe('TopGearResults', () => {
  it('opens Top Gear with the DPS and the character panel, then the rankings', () => {
    show(false);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tester');
    // Once in the banner and once in its ranking row.
    expect(screen.getAllByText('102,000')).toHaveLength(2);
    expect(screen.getByText('+2,000 DPS (+2.0%)')).toBeInTheDocument();
    expect(screen.getByText('Margin of error')).toBeInTheDocument();
    expect(sectionTitles().slice(0, 2)).toEqual(['Character panel', 'Rankings']);
  });

  it('opens a drop sim with the best drop and the rankings', () => {
    show(true);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Best drop: Sunfire Ring');
    expect(screen.queryByRole('heading', { name: 'Tester' })).not.toBeInTheDocument();
    expect(sectionTitles().slice(0, 2)).toEqual(['Rankings', 'Gear for the top result']);
  });

  it('judges each row by its own error', () => {
    show(true);
    expect(screen.getAllByText('Clear gain').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Too close to call').length).toBeGreaterThan(0);
  });

  it('follows the selected row in the summary', () => {
    show(false);
    fireEvent.click(screen.getAllByText('Early Band')[0]);
    expect(screen.getByText('Viewing: Combo 3')).toBeInTheDocument();
    expect(screen.getByText('+500 DPS (+0.5%)')).toBeInTheDocument();
  });
});

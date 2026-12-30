import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fetchJson } from '../lib/api';
import type { StatSnapshot } from '../lib/stat-snapshot';
import type { ResultItem, TopGearResult } from '../lib/types';
import type DropSourcePriority from './DropSourcePriority';
import TopGearResults from './TopGearResults';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ lightMode: true }) }));
vi.mock('../lib/useGameContext', () => ({ useGameContext: () => null, useItemBoosts: () => [] }));
vi.mock('./GearOverview', () => ({ default: () => <p>gear overview</p> }));
vi.mock('./DropSourcePriority', () => ({
  default: ({ results, context, onSelectSource }: ComponentProps<typeof DropSourcePriority>) => (
    <button type="button" onClick={() => onSelectSource('raid:boss two')}>
      {`rates ${results.length} results, pool ${context?.pool?.length ?? 'unknown'}`}
    </button>
  ),
}));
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

const show = (isDropSim: boolean, props: Partial<ComponentProps<typeof TopGearResults>> = {}) =>
  render(
    <TopGearResults
      playerName="Tester"
      playerClass="Frost Mage"
      baseDps={100_000}
      results={results}
      equippedGear={{ finger1: ring(1, 'Old Ring') }}
      dpsError={100}
      enableWishlistActions={isDropSim}
      {...props}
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

  it('rates sources on all slots and shows one that has nothing in the filtered slot', () => {
    const from = (id: number, name: string, slot: string, encounter: string) => ({
      ...ring(id, name),
      slot,
      encounter,
      source_type: 'raid',
    });
    show(true, {
      results: [
        { ...results[0], items: [from(7, 'Sunfire Ring', 'finger1', 'Boss One')] },
        { ...results[1], items: [from(8, 'Early Helm', 'head', 'Boss Two')] },
        results[2],
      ],
      dropPool: [{ item_id: 7 }, { item_id: 8 }, 'broken'],
      skippedItems: 'broken',
    });
    const slot = screen.getByRole('combobox', { name: 'Slot' });
    fireEvent.change(slot, { target: { value: 'finger1' } });
    expect(screen.queryByText('Early Helm')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'rates 3 results, pool 2' }));
    expect(slot).toHaveValue('all');
    expect(screen.getAllByText('Early Helm').length).toBeGreaterThan(0);
  });

  it('follows the selected row in the summary', () => {
    show(false);
    fireEvent.click(screen.getAllByText('Early Band')[0]);
    expect(screen.getByText('Viewing: Combo 3')).toBeInTheDocument();
    expect(screen.getByText('+500 DPS (+0.5%)')).toBeInTheDocument();
  });

  describe('stats above the gear', () => {
    const stats = {
      primary: { key: 'intellect', label: 'Intellect', value: 2090 },
      crit: { rating: 624, percent: 18.57 },
    } as StatSnapshot;
    const generatedInput =
      '# Base Actor\nmage="Tester"\n### Combo 1\nfinger1=,id=1\n### Combo 2\nprofileset."Combo 2"+=finger1=,id=7';
    const named = results.map((result) => ({
      ...result,
      profileset_name: result.delta === 0 ? 'Combo 1' : result.name,
    }));
    const button = () => screen.queryByRole('button', { name: 'Get stats for this setup' });

    it('leaves the row out when an older result has no stats', () => {
      show(false);
      expect(screen.queryByText('Your current stats')).not.toBeInTheDocument();
      expect(button()).not.toBeInTheDocument();
      expect(screen.getByText('gear overview')).toBeInTheDocument();
    });

    it('shows the current stats at once, and offers the extra sim only for other setups', () => {
      show(false, { simulatedStats: stats, generatedInput, results: named });
      expect(screen.getByText('Your current stats')).toBeInTheDocument();
      expect(screen.getByText('18.57%')).toBeInTheDocument();
      expect(button()).toBeInTheDocument();
      fireEvent.click(screen.getAllByText('Current gear').at(-1)!);
      expect(screen.getByText('Your current stats')).toBeInTheDocument();
      expect(button()).not.toBeInTheDocument();
    });

    it('keeps the current stats and offers another try when the extra sim fails', async () => {
      show(false, { simulatedStats: stats, generatedInput, results: named, parentSimId: 'fail' });
      vi.mocked(fetchJson).mockRejectedValueOnce(new Error('offline'));
      fireEvent.click(button()!);
      expect(await screen.findByRole('alert')).toHaveTextContent('Try again');
      expect(screen.getByText('18.57%')).toBeInTheDocument();
      expect(button()).toBeEnabled();
    });

    it('keeps the consumables of the chosen setup in the extra sim', async () => {
      show(false, {
        simulatedStats: stats,
        generatedInput: `${generatedInput}\nprofileset."Combo 2"+=flask=flask_b`.replace(
          '### Combo 1',
          'flask=disabled\n### Combo 1'
        ),
        results: named,
        parentSimId: 'consumables',
        simOptions: { consumables_customized: true, consumable_flask: '' },
      });
      vi.mocked(fetchJson).mockClear();
      vi.mocked(fetchJson).mockRejectedValueOnce(new Error('offline'));
      fireEvent.click(button()!);
      await screen.findByRole('alert');
      const body = JSON.parse(String(vi.mocked(fetchJson).mock.calls[0][1]?.body));
      // The generated input already holds the final consumables. With this flag the server would
      // strip them again and disable the flask of this setup.
      expect(body.consumables_customized).toBe(false);
      expect(body.simc_input.split('\n').at(-1)).toBe('flask=flask_b');
    });

    it('replaces the values and shows the change when the extra sim is done', async () => {
      show(false, { simulatedStats: stats, generatedInput, results: named, parentSimId: 'done' });
      vi.mocked(fetchJson).mockImplementation(async (url: string) =>
        url.endsWith('/api/sim')
          ? { id: 'extra' }
          : {
              status: 'done',
              result: { simulated_stats: { ...stats, crit: { rating: 594, percent: 17.91 } } },
            }
      );
      fireEvent.click(button()!);
      expect(await screen.findByText('Stats with this setup')).toBeInTheDocument();
      expect(screen.getByText('-0.66%')).toBeInTheDocument();
      expect(button()).not.toBeInTheDocument();
      vi.mocked(fetchJson).mockResolvedValue([]);
    });
  });
});

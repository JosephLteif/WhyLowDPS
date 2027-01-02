import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadWishlist } from '../lib/wishlist';
import TrinketTierHeatmap from './TrinketTierHeatmap';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../lib/useItemInfo', async (original) => ({
  ...(await original<typeof import('../lib/useItemInfo')>()),
  useItemInfo: () => ({}),
}));
vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => undefined }));
const drops = vi.hoisted(() => ({ data: { sources: {}, instances: [] } as unknown }));
vi.mock('../lib/useTrinketSources', () => ({ useTrinketSources: () => drops.data }));

const KEPT = { item_id: 1, name: 'Gaze', ilevel: 298, bonus_ids: [], origin: 'equipped' };
const WORN = { item_id: 2, name: 'Lightspire', ilevel: 289, bonus_ids: [], origin: 'equipped' };
const drop = (id: number, name: string, extra = {}) => ({
  item_id: id,
  name,
  ilevel: 289,
  bonus_ids: [],
  origin: 'bags',
  ...extra,
});
const current = {
  name: 'Currently Equipped',
  dps: 100_000,
  delta: 0,
  items: [
    { ...KEPT, slot: 'trinket1' },
    { ...WORN, slot: 'trinket2' },
  ],
};
const pair = (left: object, right: object, delta: number) => ({
  name: 'pair',
  dps: 100_000 + delta,
  delta,
  items: [
    { ...left, slot: 'trinket1' },
    { ...right, slot: 'trinket2' },
    { heatmap_kind: 'trinket' },
  ],
});
const dawn = drop(101, 'Dawn Charm');
const ember = drop(102, 'Ember Stone');
const lens = drop(103, 'Twilight Lens');

const facts = {
  baseDps: 100_000,
  dpsError: 50,
  playerName: 'Hero',
  playerRealm: 'Realm',
  playerRegion: 'US',
};
const ranking = () =>
  within(screen.getByRole('region', { name: 'Trinkets' })).getAllByRole('listitem');

describe('TrinketTierHeatmap', () => {
  beforeEach(() => {
    localStorage.clear();
    drops.data = { sources: {}, instances: [] };
  });

  it('answers what to equip and what it replaces when one trinket is locked', () => {
    render(
      <TrinketTierHeatmap
        {...facts}
        results={[current, pair(KEPT, dawn, 2_000), pair(KEPT, ember, 900)]}
      />
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Best trinket: Dawn Charm');
    const worn = screen.getByRole('list', { name: 'Your trinkets' });
    expect(worn).toHaveTextContent('Keep Gaze');
    expect(worn).toHaveTextContent('Replace Lightspire');
  });

  it('says to keep the worn trinkets when nothing beats them', () => {
    render(<TrinketTierHeatmap {...facts} results={[current, pair(KEPT, dawn, -1_153)]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Keep your trinkets');
    const worn = screen.getByRole('list', { name: 'Your trinkets' });
    expect(worn).not.toHaveTextContent('Replace');
  });

  it('shows the best partners of the trinket you click when nothing is locked', async () => {
    const user = userEvent.setup();
    render(
      <TrinketTierHeatmap
        {...facts}
        results={[
          current,
          pair(dawn, ember, 2_000),
          pair(dawn, lens, 1_500),
          pair(ember, lens, 800),
        ]}
      />
    );
    await user.click(screen.getByRole('button', { name: /^3\s*Twilight Lens/ }));
    const details = screen.getByRole('complementary', { name: 'Trinket details' });
    expect(within(details).getByRole('heading', { level: 3 })).toHaveTextContent('Twilight Lens');
    expect(
      within(details)
        .getAllByRole('button', { pressed: true })
        .map((button) => button.textContent)
    ).toEqual(['Dawn Charm+1,500']);

    await user.click(within(details).getByRole('button', { name: /Ember Stone/ }));
    await user.click(within(details).getByRole('button', { name: 'Add both to wishlist' }));
    expect(
      loadWishlist('us:realm:hero')
        .map((item) => item.item_id)
        .sort()
    ).toEqual([102, 103]);
    expect(screen.getByRole('status')).toHaveTextContent('Added 2 trinkets to your wishlist.');

    await user.click(within(details).getByRole('button', { name: 'Remove both from wishlist' }));
    expect(loadWishlist('us:realm:hero')).toEqual([]);
  });

  it('does not tell you to replace anything when the best pair is too close to call', () => {
    render(<TrinketTierHeatmap {...facts} results={[current, pair(KEPT, dawn, 60)]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Too close to call');
    expect(screen.getByRole('list', { name: 'Your trinkets' })).not.toHaveTextContent('Replace');
    expect(screen.getByRole('button', { name: /Dawn Charm.*about equal/ })).toBeInTheDocument();
  });

  it('tells apart a trinket you wear from the same one at another item level', () => {
    const lower = drop(1, 'Gaze');
    render(<TrinketTierHeatmap {...facts} results={[current, pair(lower, dawn, 2_000)]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Best pair: Gaze (289) and Dawn Charm'
    );
    const worn = screen.getByRole('list', { name: 'Your trinkets' });
    expect(worn).toHaveTextContent('Replace Gaze (298)');
    expect(worn).toHaveTextContent(/Lightspire$/);
  });

  it('opens the details on the pair the banner names, not on a lucky higher one', () => {
    const noisy = { ...pair(dawn, ember, 500), dps_error: 300 };
    const sure = { ...pair(dawn, lens, 450), dps_error: 50 };
    const view = render(<TrinketTierHeatmap {...facts} results={[current, noisy, sure]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Best pair: Dawn Charm and Twilight Lens'
    );
    const details = screen.getByRole('complementary', { name: 'Trinket details' });
    expect(within(details).getByRole('button', { pressed: true })).toHaveTextContent(
      'Twilight Lens'
    );
    view.unmount();

    render(
      <TrinketTierHeatmap
        {...facts}
        results={[
          current,
          { ...pair(KEPT, ember, 500), dps_error: 300 },
          { ...pair(KEPT, lens, 450), dps_error: 50 },
        ]}
      />
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Twilight Lens');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Twilight Lens');
  });

  it('shows each trinket as saved after saving two in a row', async () => {
    const user = userEvent.setup();
    render(
      <TrinketTierHeatmap
        {...facts}
        results={[current, pair(KEPT, dawn, 2_000), pair(KEPT, ember, 900)]}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    await user.click(screen.getByRole('button', { name: /Ember Stone/ }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    expect(screen.getByRole('button', { name: 'Remove from wishlist' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Added 1 trinket to your wishlist.');
    expect(loadWishlist('us:realm:hero')).toHaveLength(2);
  });

  it.each([
    ['a profession', 'Inscription'],
    ['a Delve season', 'Delves Season 2'],
    ['a PvP season', 'PVP Season 2 (Conquest)'],
  ])('names %s as the source without linking to a dungeon', (_, encounter) => {
    drops.data = { instances: [], sources: { 101: { source_type: '', encounter } } };
    render(<TrinketTierHeatmap {...facts} results={[current, pair(KEPT, dawn, 500)]} />);
    const details = screen.getByRole('complementary', { name: 'Trinket details' });
    expect(within(details).getByText(encounter)).toBeInTheDocument();
    expect(within(details).queryByRole('link', { name: encounter })).not.toBeInTheDocument();
  });

  it('only offers to save the trinket you do not have', async () => {
    const user = userEvent.setup();
    render(<TrinketTierHeatmap {...facts} results={[current, pair(KEPT, dawn, 500)]} />);
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    expect(loadWishlist('us:realm:hero').map((item) => item.item_id)).toEqual([101]);
  });

  it('shows eight trinkets first and filters them by name and source', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 10 }, (_, i) => drop(200 + i, `Trinket ${i}`));
    drops.data = {
      instances: [],
      sources: {
        200: { source_type: 'raid', encounter: 'Vashnik', instance_name: 'The Venomous Abyss' },
        201: { source_type: 'dungeon', encounter: 'Ziekket', instance_name: 'The Blinding Vale' },
        202: { source_type: '', encounter: 'Delves Season 2' },
        203: { source_type: '', encounter: 'PVP Season 2 (Conquest)' },
      },
    };
    render(
      <TrinketTierHeatmap
        {...facts}
        results={[current, ...many.map((item, i) => pair(KEPT, item, 5_000 - i * 400))]}
      />
    );
    expect(ranking()).toHaveLength(8);
    await user.click(screen.getByRole('button', { name: 'Show 2 more trinkets' }));
    expect(ranking()).toHaveLength(10);

    // Delves and PvP are neither a raid nor a dungeon.
    await user.click(screen.getByRole('button', { name: 'Raids' }));
    expect(ranking()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Dungeons' }));
    expect(ranking()).toHaveLength(1);
    // The rank stays the one among all trinkets.
    expect(ranking()[0]).toHaveTextContent(/^2Trinket 1Ziekket, The Blinding Vale/);

    await user.click(screen.getByRole('button', { name: 'All' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search trinkets' }), 'nothing');
    expect(screen.getByText('No trinkets match "nothing".')).toBeInTheDocument();
  });

  it('opens the details under the trinket on a narrow screen', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<TrinketTierHeatmap {...facts} results={[current, pair(KEPT, dawn, 500)]} />);
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    const row = screen.getByRole('button', { name: /Dawn Charm/ });
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Dawn Charm');
    await user.click(row);
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('only offers old seasons when the sim included them', async () => {
    const user = userEvent.setup();
    const results = [
      current,
      pair(KEPT, drop(101, 'New Charm', { current_season: true }), 10),
      pair(KEPT, drop(102, 'Old Charm', { current_season: false }), 20),
    ];
    const view = render(<TrinketTierHeatmap {...facts} results={results} />);
    expect(screen.queryByRole('checkbox', { name: /old-season/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Old Charm')).not.toBeInTheDocument();

    view.rerender(<TrinketTierHeatmap {...facts} results={results} allowLegacyToggle />);
    await user.click(screen.getByRole('checkbox', { name: /old-season/i }));
    expect(screen.getAllByText('Old Charm').length).toBeGreaterThan(0);
  });

  it('still shows the tier slots of a tier sim', () => {
    const tier = {
      name: 'tier',
      dps: 100_500,
      delta: 500,
      items: [
        { slot: 'head', item_id: 9 },
        { heatmap_kind: 'tier', tier_pieces: 2 },
      ],
    };
    render(<TrinketTierHeatmap {...facts} results={[tier]} />);
    expect(screen.getByRole('heading', { name: 'Best tier slots' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

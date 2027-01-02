import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeSimAgainState } from '../lib/sim-return';
import { clearRemembered } from '../lib/remembered-json';
import DropFinderPage from './page';

type Payload = { drop_items: Record<string, unknown>[] } | null;
const submitted = vi.hoisted(() => ({ build: null as null | (() => Promise<Payload>) }));
const server = vi.hoisted(() => ({
  tracksFail: false,
  raids: false,
  drops: null as null | Promise<unknown>,
}));

vi.mock('../components/SimContext', () => ({
  useSimContext: () => ({
    simcInput:
      'mage="Test"\nlevel=90\nspec=fire\nregion=eu\nserver=test\nhead=,id=1,crafted_stats=36/49\n',
    scenarios: [],
    fightStyle: 'Patchwerk',
    targetCount: 1,
    fightLength: 300,
    threads: 0,
    maxCombinations: 500,
  }),
}));
vi.mock('../lib/useSimSubmit', () => ({
  useSimSubmit: ({ buildPayload }: { buildPayload: () => Promise<Payload> }) => {
    submitted.build = buildPayload;
    return { submit: vi.fn(), submitting: false, error: '', buttonLabel: (text: string) => text };
  },
}));
vi.mock('../lib/sim-return', () => ({
  consumeSimAgainState: vi.fn(() => null),
  consumeSimReturnNotice: vi.fn(() => null),
}));

const pool = (id: number, type: string, name: string) => ({
  id,
  type,
  name,
  encounters: [{ id, name }],
});
const context = {
  schema_version: 1,
  classes: [],
  pools: { delves: -801, crafted_epic: -805, raids: -810 },
};
const item = (id: number, name: string, extra = {}) => ({
  item_id: id,
  name,
  icon: '',
  quality: 4,
  ilevel: 100,
  inventory_type: 1,
  encounter: 'Cache',
  ...extra,
});

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  getGameContext: vi.fn(async () => context),
  fetchJson: vi.fn(async (url: string) => {
    if (url.endsWith('/api/instances')) {
      return [
        ...(server.raids
          ? [
              { ...pool(900, 'raid', 'First Raid'), current_season: true },
              { ...pool(901, 'raid', 'Second Raid'), current_season: true },
            ]
          : []),
        pool(-801, 'delve-zzz9', 'Delves Season 1'),
        pool(-805, 'professionFarRealmEpic', 'Epic items'),
        pool(-807, 'moon-fishing-zzz9', 'Moon Fishing'),
      ];
    }
    if (url.endsWith('/api/game-context')) return context;
    if (url.endsWith('/api/season-config')) {
      return {
        season: 'Far Realm Season 1',
        raid_difficulties: [],
        dungeon_categories: [],
        source_tracks: {
          delves: [
            { key: 'champion', label: 'Tier 8+', track: 'Champion', level: 2, sortOrder: 1 },
            { key: 'hero', label: 'Bounty map', track: 'Hero', level: 1, sortOrder: 2 },
          ],
        },
      };
    }
    if (url.endsWith('/api/upgrade-tracks')) {
      if (server.tracksFail) throw new Error('offline');
      return ['Champion', 'Hero'].flatMap((name, track) =>
        [1, 2, 3].map((level) => ({
          name,
          level,
          max: 3,
          itemLevel: 500 + track * 100 + level,
          bonus_id: 50 + track * 10 + level,
          quality: 4,
        }))
      );
    }
    if (url.endsWith('/api/data/missives')) {
      return [{ token: 'haste/mastery', label: 'Haste / Mastery', bonus_ids: [88] }];
    }
    if (url.includes('/instances/drops') && server.drops) return server.drops;
    if (url.includes('/instances/900/drops')) return { Head: [item(31, 'Raid Hood')] };
    if (url.includes('/instances/-801/drops')) {
      return { Head: [item(11, 'Delve Hood', { instance_id: -801 })] };
    }
    if (url.includes('/instances/-805/drops')) {
      return {
        Head: [item(21, 'Woven Hood', { stats: [{ id: 24 }, { id: 25 }], crafted_levels: [620] })],
      };
    }
    return [];
  }),
}));

const openCategory = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));

describe('Drop Finder sources', () => {
  beforeEach(() => {
    server.tracksFail = false;
    server.raids = false;
    server.drops = null;
    clearRemembered();
    vi.mocked(consumeSimAgainState).mockReturnValue(null);
  });

  it('offers only the sources of the season and sends their item level and labels', async () => {
    render(<DropFinderPage />);
    await openCategory('Delves');
    expect(screen.queryByRole('button', { name: 'Prey' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Raids' })).toBeNull();
    expect(screen.queryByText('Moon Fishing')).toBeNull();

    fireEvent.click(await screen.findByText('Delve Hood'));
    fireEvent.click(screen.getByRole('button', { name: /Tier 8\+/ }));
    await waitFor(async () => {
      const items = (await submitted.build?.())?.drop_items ?? [];
      expect(items[0]).toMatchObject({
        item_id: 11,
        ilevel: 502,
        bonus_ids: [52],
        source_type: 'delve',
        instance_name: 'Delves Season 1',
        encounter: 'Cache',
      });
    });
  });

  it("crafts with the character's own stats", async () => {
    render(<DropFinderPage />);
    await openCategory('Crafted');
    fireEvent.click(await screen.findByText('Woven Hood'));
    await waitFor(async () => {
      const items = (await submitted.build?.())?.drop_items ?? [];
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        ilevel: 620,
        bonus_ids: [88],
        simc_string: ',id=21,bonus_id=88,crafted_stats=36/49',
        source_type: 'profession',
      });
    });
  });

  it('opens the first source when the saved one belongs to an older season', async () => {
    vi.mocked(consumeSimAgainState).mockReturnValue({
      category: 'prey',
      selectedId: '-99',
      selected: [5],
      sourceSettings: { choices: { delves: 'gone' }, craftedLevel: 'x' },
    });
    render(<DropFinderPage />);
    expect(await screen.findByText('Delve Hood')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delves' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('never sims a saved source whose reward ranks did not load', async () => {
    server.tracksFail = true;
    vi.mocked(consumeSimAgainState).mockReturnValue({
      category: 'delves',
      selectedId: '-801',
      selected: [11],
    });
    render(<DropFinderPage />);
    expect(await screen.findByText(/not available right now/)).toBeInTheDocument();
    expect(screen.queryByText('Delve Hood')).toBeNull();
    expect(await submitted.build?.()).toBeNull();
  });

  it('starts on Raids', async () => {
    server.raids = true;
    render(<DropFinderPage />);
    expect(await screen.findByRole('button', { name: 'First Raid' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Raids' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the loot in place while a changed selection loads', async () => {
    server.raids = true;
    let answer: (drops: unknown) => void = () => {};
    server.drops = new Promise((resolve) => (answer = resolve));
    render(<DropFinderPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'First Raid' }));
    // One raid is sent as a list of one, like every raid selection.
    answer({ Head: [item(31, 'Raid Hood')] });
    const loot = await screen.findByText('Raid Hood');

    server.drops = new Promise((resolve) => (answer = resolve));
    fireEvent.click(screen.getByRole('button', { name: 'Second Raid' }));
    expect(loot).toBeInTheDocument();
    expect(loot.closest('[aria-busy="true"]')).not.toBeNull();

    answer({ Head: [item(32, 'Other Hood')] });
    expect(await screen.findByText('Other Hood')).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});

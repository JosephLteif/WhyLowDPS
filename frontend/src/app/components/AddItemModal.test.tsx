import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchJson } from '../lib/api';
import AddItemModal from './AddItemModal';

const info = (level: number) => ({
  track: 'Hero',
  level,
  max_level: 6,
  ilvl: 300 + level * 3,
  bonus_id: 100 + level,
  quality: 4,
});
const drop = (id: number, name: string, level: number) => ({
  item_id: id,
  name,
  icon: '',
  quality: 4,
  ilevel: 300,
  inventory_type: 1,
  encounter: 'Boss',
  encounter_id: id,
  instance_name: 'Raid',
  instance_id: 10,
  source_type: 'raid',
  current_season: true,
  difficulty_info: { heroic: info(level) },
});

vi.mock('../lib/useGameContext', () => ({ useItemBoosts: () => [] }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  getGameContext: vi.fn().mockResolvedValue(null),
  fetchJson: vi.fn(async (url: string) => {
    if (url.endsWith('/api/instances')) {
      return [
        {
          id: 9,
          name: 'Last Season Raid',
          type: 'raid',
          current_season: false,
          encounters: [{ id: 2, name: 'Old Boss' }],
        },
        {
          id: 10,
          name: 'Raid',
          type: 'raid',
          current_season: true,
          encounters: [{ id: 1, name: 'Boss' }],
        },
      ];
    }
    if (url.includes('/season-config')) {
      return {
        raid_difficulties: [{ key: 'heroic', label: 'Heroic', track: 'Hero' }],
        dungeon_difficulties: [],
        dungeon_categories: [],
      };
    }
    if (url.includes('/upgrade-tracks')) {
      return [1, 2, 3, 4, 5, 6].map((level) => ({
        name: 'Hero',
        level,
        max: 6,
        itemLevel: 300 + level * 3,
        bonus_id: 100 + level,
        quality: 4,
      }));
    }
    if (url.includes('/drops'))
      return { Head: [drop(1, 'Early Helm', 1), drop(2, 'Late Helm', 4)] };
    return [];
  }),
}));

const modal = (isOpen = true) => (
  <AddItemModal isOpen={isOpen} onClose={vi.fn()} onAdd={vi.fn()} className="mage" />
);

describe('Loot Browser shared level', () => {
  beforeEach(() => localStorage.clear());

  it('raises lower drops, leaves higher ones alone and resets after closing', async () => {
    const view = render(modal());
    const menu = await screen.findByLabelText('Upgrade all to');
    const levels = () => view.container.textContent;
    await waitFor(() => expect(levels()).toContain('Late Helm'));
    expect(levels()).toContain('303');
    expect(levels()).toContain('312');

    fireEvent.change(menu, { target: { value: '3' } });
    await waitFor(() => expect(levels()).toContain('309'));
    expect(levels()).toContain('312');
    expect(levels()).not.toContain('303');

    view.rerender(modal(false));
    view.rerender(modal());
    expect(await screen.findByLabelText('Upgrade all to')).toHaveValue('');
  });

  it('goes to a current raid when the Raid tab is chosen', async () => {
    render(modal());
    await screen.findByLabelText('Upgrade all to');
    vi.mocked(fetchJson).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Tier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Raid' }));
    await screen.findByText('Late Helm');
    const urls = vi.mocked(fetchJson).mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.includes('/instances/9/'))).toBe(false);
  });
});

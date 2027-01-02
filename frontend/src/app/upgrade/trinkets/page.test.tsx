import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import UpgradeTrinketsPage from './page';

const submit = vi.hoisted(() => ({
  options: null as null | { buildPayload: () => Record<string, unknown> },
}));

vi.mock('../../components/SimContext', () => ({
  useSimContext: () => ({ simcInput: 'monk="A"\nspec=windwalker\n' }),
}));
vi.mock('../../components/SimulationLaunchButton', () => ({
  default: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
}));
vi.mock('../../lib/useGameContext', () => ({ useGameContext: () => null }));
vi.mock('../../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => {} }));
vi.mock('../../lib/useSimSubmit', () => ({
  useSimSubmit: (options: { buildPayload: () => Record<string, unknown> }) => {
    submit.options = options;
    return {
      submit: vi.fn(),
      submitting: false,
      error: '',
      buttonLabel: (label: string) => label,
    };
  },
}));

const track = (name: string, itemLevels: number[]) =>
  itemLevels.map((itemLevel, index) => ({
    name,
    itemLevel,
    level: index + 1,
    max: itemLevels.length,
  }));
// Tracks overlap, like in the game: 308 is both Champion 3/3 and Hero 2/3.
const seasonOne = [
  ...track('Veteran', [279, 282, 289]),
  ...track('Champion', [292, 305, 308]),
  ...track('Hero', [305, 308, 321]),
];

async function renderPage(upgradeTracks: unknown = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        new Response(url.includes('/api/upgrade-tracks') ? JSON.stringify(upgradeTracks) : '[]')
    )
  );
  const view = render(<UpgradeTrinketsPage />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return view;
}

const tier = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Tier' });
const level = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Target item level' });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

it.each([
  ['My spec', 'auto', false],
  ['Tanks', 'tank', true],
  // The sim must not fall back to the role of your own spec here.
  ['Anyone', 'all', true],
])('sims the trinkets usable by %s', async (label, rolePools, ignoreSpec) => {
  await renderPage();
  fireEvent.click(screen.getByRole('radio', { name: label }));
  expect(screen.getByRole('radio', { name: label })).toBeChecked();
  expect(submit.options!.buildPayload()).toMatchObject({
    heatmap_role_pools: rolePools,
    heatmap_ignore_spec_restrictions: ignoreSpec,
  });
});

it('starts at the top of the Champion track the first time', async () => {
  await renderPage(seasonOne);
  expect(tier()).toHaveValue('Champion');
  expect(level()).toHaveValue('308');
  expect(submit.options!.buildPayload()).toMatchObject({ heatmap_target_ilevel: 308 });
});

it('remembers the chosen track and level, also when a new season raises the item levels', async () => {
  const first = await renderPage(seasonOne);
  fireEvent.change(tier(), { target: { value: 'Veteran' } });
  expect(level()).toHaveValue('289');
  fireEvent.change(level(), { target: { value: '282' } });
  first.unmount();

  const second = await renderPage(seasonOne);
  expect(tier()).toHaveValue('Veteran');
  expect(level()).toHaveValue('282');
  second.unmount();

  await renderPage([...track('Veteran', [329, 332, 339]), ...track('Champion', [342, 355, 358])]);
  expect(tier()).toHaveValue('Veteran');
  expect(level()).toHaveValue('332');
});

it('remembers the track when two tracks share an item level', async () => {
  const first = await renderPage(seasonOne);
  fireEvent.change(tier(), { target: { value: 'Hero' } });
  expect(level()).toHaveValue('308');
  first.unmount();

  await renderPage(seasonOne);
  expect(tier()).toHaveValue('Hero');
  expect(level()).toHaveValue('308');
});

it('uses the item level of an earlier sim over the remembered one', async () => {
  localStorage.setItem(
    'whylowdps_trinket_item_level',
    JSON.stringify({ track: 'Veteran', level: 1 })
  );
  sessionStorage.setItem(
    'whylowdps_sim_restore_state_v1:upgrade-trinkets',
    JSON.stringify({ tier: 'Hero', targetIlevel: 305 })
  );
  await renderPage(seasonOne);
  expect(tier()).toHaveValue('Hero');
  expect(level()).toHaveValue('305');
});

it('keeps the chosen level when loading the tiers again fails', async () => {
  await renderPage(seasonOne);
  fireEvent.change(level(), { target: { value: '292' } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/api/upgrade-tracks') ? new Response('', { status: 500 }) : new Response('[]')
    )
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(tier()).toHaveValue('Champion');
  expect(level()).toHaveValue('292');
});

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

const PREVIEW = {
  trinket_count: 40,
  combo_count: 496,
  max_paired: 32,
  needs_quick_test: true,
  below_target: [
    { item_id: 1, name: 'Heart of Wind', ilevel: 308 },
    { item_id: 2, name: 'Emberwing Feather', ilevel: 308 },
  ],
  above_target: [{ item_id: 3, name: 'Darkmoon Dominion: Hunt', ilevel: 292 }],
};

const previewRequests: Record<string, unknown>[] = [];
let previewResponse: () => Response;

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
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/trinket-matrix/preview')) {
        previewRequests.push(JSON.parse(String(init?.body)));
        return previewResponse();
      }
      return new Response(
        url.includes('/api/upgrade-tracks') ? JSON.stringify(upgradeTracks) : '[]'
      );
    })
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
  previewRequests.length = 0;
  previewResponse = () => new Response(JSON.stringify(PREVIEW));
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

it('sims Mythic+ and Mythic 0 trinkets as separate sources', async () => {
  await renderPage();
  expect(submit.options!.buildPayload()).toMatchObject({ heatmap_trinket_sources: 'raid,dungeon' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic+' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic 0' }));
  expect(submit.options!.buildPayload()).toMatchObject({ heatmap_trinket_sources: 'raid,mythic0' });
});

it('shows the count of the backend and every trinket that is left out', async () => {
  await renderPage();
  expect(await screen.findByText('496 combos')).toBeInTheDocument();
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent('496 combos from 40 trinkets');
  expect(status).toHaveTextContent('a quick test picks 32 of them first');
  expect(status).toHaveTextContent(
    '2 trinkets only go up to 308: Heart of Wind, Emberwing Feather'
  );
  expect(status).toHaveTextContent('Not simmed');
  expect(status).toHaveTextContent('Darkmoon Dominion: Hunt');
  // The count is for exactly the sim that would be sent.
  expect(previewRequests.at(-1)).toEqual(submit.options!.buildPayload());
});

it('counts nothing without a source', async () => {
  await renderPage();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Raid' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic+' }));
  expect(await screen.findByText(/No trinkets to compare/)).toBeInTheDocument();
});

it.each([
  [
    'the reason of the backend',
    '{"detail":"Could not detect character class."}',
    /character class/,
  ],
  ['a plain message without one', 'Bad gateway', /Could not count the trinkets/],
])('shows %s when counting fails', async (_, body, message) => {
  await renderPage();
  const status = screen.getByRole('status');
  previewResponse = () => new Response(body, { status: 502 });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic 0' }));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.queryByText(/No trinkets to compare/)).not.toBeInTheDocument();
  // The same element stays, so screen readers announce the change.
  expect(screen.getByRole('status')).toBe(status);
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

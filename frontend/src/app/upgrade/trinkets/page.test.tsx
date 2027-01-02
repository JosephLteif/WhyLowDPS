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

async function renderPage() {
  render(<UpgradeTrinketsPage />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(async () => {
  sessionStorage.clear();
  previewRequests.length = 0;
  previewResponse = () => new Response(JSON.stringify(PREVIEW));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/api/trinket-matrix/preview')) return new Response('[]');
      previewRequests.push(JSON.parse(String(init?.body)));
      return previewResponse();
    })
  );
  await renderPage();
});

it.each([
  ['My spec', 'auto', false],
  ['Tanks', 'tank', true],
  // The sim must not fall back to the role of your own spec here.
  ['Anyone', 'all', true],
])('sims the trinkets usable by %s', (label, rolePools, ignoreSpec) => {
  fireEvent.click(screen.getByRole('radio', { name: label }));
  expect(screen.getByRole('radio', { name: label })).toBeChecked();
  expect(submit.options!.buildPayload()).toMatchObject({
    heatmap_role_pools: rolePools,
    heatmap_ignore_spec_restrictions: ignoreSpec,
  });
});

it('sims Mythic+ and Mythic 0 trinkets as separate sources', () => {
  expect(submit.options!.buildPayload()).toMatchObject({ heatmap_trinket_sources: 'raid,dungeon' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic+' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic 0' }));
  expect(submit.options!.buildPayload()).toMatchObject({ heatmap_trinket_sources: 'raid,mythic0' });
});

it('shows the count of the backend and every trinket that is left out', async () => {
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
  const status = screen.getByRole('status');
  previewResponse = () => new Response(body, { status: 502 });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mythic 0' }));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.queryByText(/No trinkets to compare/)).not.toBeInTheDocument();
  // The same element stays, so screen readers announce the change.
  expect(screen.getByRole('status')).toBe(status);
});

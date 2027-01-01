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

beforeEach(async () => {
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]'))
  );
  render(<UpgradeTrinketsPage />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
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

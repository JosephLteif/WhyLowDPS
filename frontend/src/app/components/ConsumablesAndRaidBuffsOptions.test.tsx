import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SimProvider } from './SimContext';
import { ConsumablesAndRaidBuffsOptions } from './SimSharedConfigSections';

const route = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('./ActiveCharacterContext', () => {
  const setCharacter = () => {};
  return { useActiveCharacter: () => ({ setCharacter }) };
});
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => {} }));

async function show(pathname: string) {
  route.pathname = pathname;
  render(
    <SimProvider>
      <ConsumablesAndRaidBuffsOptions />
    </SimProvider>
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  fireEvent.click(screen.getByRole('button', { name: 'Edit consumables and raid buffs' }));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('whylowdps_multi_consumables_enabled', 'true');
  localStorage.setItem('whylowdps_matrix_flasks', '["flask_a","flask_b"]');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }))
  );
});

it('offers multi-select in Top Gear, which sims every choice', async () => {
  await show('/top-gear');
  expect(screen.getByText('Multi-select')).toBeInTheDocument();
  expect(screen.getByText(/2 consumables/)).toBeInTheDocument();
});

it('does not count multi-select choices in Drop Finder, which sims one set', async () => {
  await show('/drop-finder');
  expect(screen.queryByText('Multi-select')).not.toBeInTheDocument();
  expect(screen.getByText(/No consumables/)).toBeInTheDocument();
});

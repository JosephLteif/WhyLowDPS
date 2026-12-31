import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SimProvider } from './SimContext';
import SetupBar from './shared/SetupBar';
import { FightSetupOptions } from './SimSharedConfigSections';

vi.mock('./ActiveCharacterContext', () => {
  const setCharacter = () => {};
  return { useActiveCharacter: () => ({ setCharacter }) };
});
vi.mock('next/navigation', () => ({ usePathname: () => '/top-gear' }));

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const tile = () => screen.getByRole('button', { name: /^Fight/ });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ max_scenarios: 2 })))
  );
  render(
    <SimProvider>
      <SetupBar header={null}>
        <FightSetupOptions />
      </SetupBar>
    </SimProvider>
  );
  fireEvent.click(tile());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

it('sets the length and bosses, and keeps the bosses in range', () => {
  click('8:00');
  expect(screen.getByRole('button', { name: '8:00' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Fewer bosses' })).toBeDisabled();
  for (let i = 1; i < 10; i += 1) click('More bosses');
  expect(screen.getByRole('button', { name: 'More bosses' })).toBeDisabled();
  expect(tile()).toHaveTextContent('Patchwerk, 8:00, 10 bosses');
});

it('says that a run sims only the added fights, and blocks repeats and too many', () => {
  click('Add this fight');
  expect(screen.getByRole('status')).toHaveTextContent('This run sims only this fight');
  expect(screen.getByRole('button', { name: 'Add this fight' })).toBeDisabled();

  click('3:00');
  expect(screen.getByText('Not in this run until you add it.')).toBeInTheDocument();
  click('Add this fight');
  expect(screen.getByRole('status')).toHaveTextContent('This run sims these 2 fights');
  expect(tile()).toHaveTextContent('2 fights');

  click('8:00');
  expect(screen.getByRole('button', { name: 'Add this fight' })).toBeDisabled();
  expect(screen.getByText('You can compare up to 2 fights.')).toBeInTheDocument();

  click('Remove Patchwerk, 3:00, 1 boss');
  expect(screen.getByRole('status')).toHaveTextContent('This run sims only this fight');
  click('Clear all');
  expect(tile()).toHaveTextContent('Patchwerk, 8:00, 1 boss');
});

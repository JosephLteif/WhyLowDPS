import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  buildCharacterDefaultsKey,
  getAllAppDefaultOptions,
  setAppDefaultOption,
  setLastActiveCharacterDefaultsKey,
} from '../lib/default-options';
import DefaultOptionsSettingsCard from './DefaultOptionsSettingsCard';

vi.mock('./SimContext', () => ({ useSimContext: () => ({ simcInput: '' }) }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ lightMode: true }) }));
vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => {} }));

const characterKey = buildCharacterDefaultsKey('eu', 'sample', 'Samplemonk')!;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const buff = (name: RegExp) => screen.getByRole('checkbox', { name });

beforeEach(async () => {
  localStorage.clear();
  setLastActiveCharacterDefaultsKey(characterKey);
  setAppDefaultOption('consumable.food', 'brand_new_food');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}'))
  );
  render(<DefaultOptionsSettingsCard />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

it('saves fight and buff defaults', () => {
  click('8:00');
  click('More bosses');
  click('Clear');
  fireEvent.click(buff(/Power Infusion/));

  const saved = getAllAppDefaultOptions();
  expect(saved['fight.fightLength']).toBe(480);
  expect(saved['fight.targetCount']).toBe(2);
  expect(saved['raid.powerInfusion']).toBe(true);
  for (const [key, value] of Object.entries(saved)) {
    if (key.startsWith('raid.') && key !== 'raid.powerInfusion') expect(value).toBe(false);
  }
});

it('saves a default for one character and can go back to the global one', () => {
  click('8:00');
  click('Character Overrides');
  expect(screen.queryByRole('button', { name: 'Use Global' })).not.toBeInTheDocument();
  expect(buff(/Skyfury/)).toHaveAccessibleName(/Global/);

  click('3:00');
  fireEvent.click(buff(/Skyfury/));
  expect(getAllAppDefaultOptions({ characterKey })['fight.fightLength']).toBe(180);
  expect(getAllAppDefaultOptions()['fight.fightLength']).toBe(480);
  expect(buff(/Skyfury/)).not.toHaveAccessibleName(/Global/);

  click('Use Global');
  expect(getAllAppDefaultOptions({ characterKey })['fight.fightLength']).toBe(480);
});

it('lists the beta buff last', () => {
  const buffs = screen.getByText('Raid buffs').parentElement!.parentElement!;
  expect(within(buffs).getAllByRole('checkbox').at(-1)).toHaveAccessibleName(
    'Power Infusion (Beta)'
  );
});

it('keeps a saved item when the lists cannot be loaded', () => {
  expect(getAllAppDefaultOptions()['consumable.food']).toBe('brand_new_food');
});

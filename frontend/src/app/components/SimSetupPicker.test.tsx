import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_USER_SCOPE_CHANGED_EVENT } from '../lib/api';
import { SIM_SETUPS_STORAGE_KEY } from '../lib/sim-setups-store';
import { SimProvider, useSimContext } from './SimContext';
import SimSetupPicker from './SimSetupPicker';
import { ConsumablesAndRaidBuffsOptions } from './SimSharedConfigSections';

vi.mock('./ActiveCharacterContext', () => {
  const setCharacter = () => {};
  return { useActiveCharacter: () => ({ setCharacter }) };
});

vi.mock('next/navigation', () => ({ usePathname: () => '/top-gear' }));
vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => {} }));

let options: unknown;

function Settings() {
  const ctx = useSimContext();
  return (
    <>
      <output aria-label="settings">
        {[ctx.targetCount, ctx.consumableFlask || 'none', ctx.customApl || 'none'].join('|')}
      </output>
      <button onClick={() => ctx.setTargetCount(7)}>Seven bosses</button>
    </>
  );
}

const settings = () => screen.getByLabelText('settings').textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const openMenu = () => click(/^Saved setups/);
/** Opens the menu first, since its items only show while it is open. */
const pick = (name: string) => {
  openMenu();
  click(name);
};
const store = (setups: unknown[], activeId: string | null = null) =>
  localStorage.setItem(SIM_SETUPS_STORAGE_KEY, JSON.stringify({ version: 1, activeId, setups }));
const setup = (id: string, name: string, values: object) => ({ id, name, values });

async function show() {
  render(
    <SimProvider>
      <SimSetupPicker />
      <ConsumablesAndRaidBuffsOptions />
      <Settings />
    </SimProvider>
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  window.dispatchEvent(new Event(BROWSER_USER_SCOPE_CHANGED_EVENT));
  localStorage.clear();
  sessionStorage.clear();
  options = {
    flasks: [{ key: 'new_flask', token: 'new_flask', label: 'New', icon: '' }],
    foods: [],
    potions: [],
    augments: [],
    temp_enchants: [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.includes('consumable-options') ? options : { max_scenarios: 10 };
      if (body === null) throw new Error('offline');
      return new Response(JSON.stringify(body));
    })
  );
});

describe('SimSetupPicker', () => {
  it('saves, marks edits and applies again', async () => {
    await show();
    pick('Save as new');
    fireEvent.change(screen.getByLabelText('Name for the new setup'), {
      target: { value: 'Raid boss' },
    });
    click('Save');
    const menu = screen.getByRole('button', { name: 'Saved setups: Raid boss' });
    expect(menu).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    openMenu();
    expect(screen.getByRole('button', { name: 'Raid boss' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Raid boss' })).toBeNull();
    expect(screen.queryByText('Edited')).toBeNull();

    click('Seven bosses');
    expect(screen.getByText('Edited')).toBeInTheDocument();
    pick('Raid boss');
    await waitFor(() => expect(settings()).toBe('1|none|none'));
    expect(screen.queryByText('Edited')).toBeNull();
  });

  it('asks before a save empties SimC text', async () => {
    store([setup('a', 'Route', { customApl: 'actions=/wait' })], 'a');
    const saved = () => JSON.parse(localStorage.getItem(SIM_SETUPS_STORAGE_KEY)!).setups[0].values;
    // After a restart the setup is still in use, but the text is not.
    await show();
    click('Save');
    expect(screen.getByText(/settings that are empty now: Custom APL/)).toBeInTheDocument();
    expect(saved().customApl).toBe('actions=/wait');
    click('Cancel');
    expect(saved().customApl).toBe('actions=/wait');
    click('Save');
    click('Save anyway');
    await waitFor(() => expect(saved().customApl).toBe(''));
  });

  it('keeps the keyboard position after a rename', async () => {
    store([setup('a', 'Raid', {})]);
    await show();
    pick('Manage setups');
    click('Rename Raid');
    click('Save');
    expect(screen.getByRole('button', { name: 'Done managing setups' })).toHaveFocus();
  });

  it('says what was replaced, keeps the saved setup and can undo', async () => {
    store([setup('a', 'Old raid', { targetCount: 3, consumableFlask: 'old_flask' })]);
    const before = JSON.parse(localStorage.getItem(SIM_SETUPS_STORAGE_KEY)!).setups;
    await show();
    click('Seven bosses');
    pick('Old raid');
    await screen.findByText(/Old Flask is no longer available/);
    expect(settings()).toBe('3|none|none');
    expect(screen.queryByText('Edited')).toBeNull();
    expect(JSON.parse(localStorage.getItem(SIM_SETUPS_STORAGE_KEY)!).setups).toEqual(before);
    click('Undo');
    expect(settings()).toBe('7|none|none');
    openMenu();
    expect(screen.getByRole('button', { name: 'Old raid' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('keeps the first undo when switching between setups', async () => {
    store([setup('a', 'Two', { targetCount: 2 }), setup('b', 'Three', { targetCount: 3 })]);
    await show();
    click('Seven bosses');
    pick('Two');
    await waitFor(() => expect(settings()).toBe('2|none|none'));
    pick('Three');
    await waitFor(() => expect(settings()).toBe('3|none|none'));
    click('Undo');
    expect(settings()).toBe('7|none|none');
  });

  it('keeps saved items when the lists cannot be loaded', async () => {
    options = null;
    store([setup('a', 'Old raid', { consumableFlask: 'old_flask' })]);
    await show();
    pick('Old raid');
    await waitFor(() => expect(settings()).toBe('1|old_flask|none'));
    expect(screen.queryByText(/no longer available/)).toBeNull();
  });

  it('turns multi-select off so the picks in the setup count, and undo turns it on', async () => {
    localStorage.setItem('whylowdps_multi_consumables_enabled', 'true');
    store([setup('a', 'Raid', {})]);
    await show();
    pick('Raid');
    await screen.findByText(/Multi-select for consumables was turned off/);
    expect(localStorage.getItem('whylowdps_multi_consumables_enabled')).toBe('false');
    click('Undo');
    expect(localStorage.getItem('whylowdps_multi_consumables_enabled')).toBe('true');
  });

  it('deletes only after a confirmation', async () => {
    store([setup('a', 'Raid', {})]);
    await show();
    pick('Manage setups');
    click('Delete Raid');
    expect(JSON.parse(localStorage.getItem(SIM_SETUPS_STORAGE_KEY)!).setups).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete Raid' })).toBeNull());
  });

  it('shows SimC text in an import and can leave it out', async () => {
    await show();
    pick('Manage setups');
    click('Import a setup');
    fireEvent.change(screen.getByLabelText('Paste an exported setup'), {
      target: {
        value: JSON.stringify({
          type: 'whylowdps-sim-setup',
          version: 1,
          name: 'Friend',
          values: { targetCount: 2, customApl: 'input=secret.txt' },
        }),
      },
    });
    click('Import');
    expect(screen.getByRole('alert')).toHaveTextContent('Only keep it if you trust');
    expect(screen.getByText('input=secret.txt')).toBeInTheDocument();
    expect(localStorage.getItem(SIM_SETUPS_STORAGE_KEY)).toBeNull();
    click('Import without the SimC text');
    pick('Friend');
    await waitFor(() => expect(settings()).toBe('2|none|none'));
  });

  it('reports full storage instead of failing', async () => {
    await show();
    pick('Save as new');
    fireEvent.change(screen.getByLabelText('Name for the new setup'), { target: { value: 'X' } });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    click('Save');
    setItem.mockRestore();
    expect(screen.getByRole('alert')).toHaveTextContent('storage is full');
  });
});

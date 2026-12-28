import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_CHARACTER_SIMC } from '../lib/sample-character';
import SimSharedConfig from './SimSharedConfig';

const state = vi.hoisted(() => ({ initialInput: '', activeTour: null as string | null }));

vi.mock('next/navigation', () => ({ usePathname: () => '/top-gear' }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue('') }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ lightMode: true }) }));
vi.mock('./GuidedTour', () => ({ useGuidedTour: () => ({ activeTour: state.activeTour }) }));
vi.mock('./TalentPicker', () => ({ default: () => null }));
vi.mock('./SimSetupPicker', () => ({ default: () => null }));
vi.mock('./SimcProfileDropdown', () => ({
  default: ({ onSelectHistoryProfile }: { onSelectHistoryProfile: (idx: number) => void }) => (
    <button onClick={() => onSelectHistoryProfile(0)}>Pick recent</button>
  ),
}));
vi.mock('./SimSharedConfigSections', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./SimSharedConfigSections')>()),
  FightSetupOptions: () => null,
  ConsumablesAndRaidBuffsOptions: () => null,
  AdvancedOptions: () => null,
}));
vi.mock('../lib/useGameContext', () => ({ useGameContext: () => null }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  listSavedRoutes: vi.fn().mockResolvedValue([]),
}));
vi.mock('./SimContext', () => ({
  useSimContext: () => {
    const [simcInput, setSimcInput] = useState(state.initialInput);
    return { simcInput, setSimcInput, simcFooter: '', setSimcFooter: vi.fn() };
  },
}));
vi.mock('./useSimcProfileSelector', () => ({
  useSimcProfileSelector: ({ setSimcInput }: { setSimcInput: (value: string) => void }) => ({
    simcInputHistory: [],
    bnetProfiles: [],
    setDeleteProfileId: vi.fn(),
    handleSetSimcInput: setSimcInput,
    handleSelectHistoryProfile: vi.fn(),
  }),
}));

const exportBox = () => screen.getByPlaceholderText(/type \/simc/);

describe('SimSharedConfig export box', () => {
  beforeEach(() => {
    state.initialInput = '';
    state.activeTour = null;
  });

  it('opens and closes with the button in the character bar', () => {
    state.initialInput = SAMPLE_CHARACTER_SIMC;
    render(<SimSharedConfig />);
    expect(exportBox()).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Change character' }));
    expect(exportBox()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(exportBox()).not.toBeVisible();
  });

  it('stays open while an export is typed by hand', () => {
    render(<SimSharedConfig />);
    fireEvent.change(exportBox(), { target: { value: SAMPLE_CHARACTER_SIMC } });
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(exportBox()).toBeVisible();
  });

  it('closes after a whole export is pasted', () => {
    render(<SimSharedConfig />);
    fireEvent.paste(exportBox(), { clipboardData: { getData: () => SAMPLE_CHARACTER_SIMC } });
    fireEvent.change(exportBox(), { target: { value: SAMPLE_CHARACTER_SIMC } });
    expect(exportBox()).not.toBeVisible();
  });

  it('loads the sample character and shows it', () => {
    render(<SimSharedConfig />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a sample character' }));
    expect(screen.getByRole('button', { name: 'Change character' })).toBeInTheDocument();
    expect(exportBox()).not.toBeVisible();
  });

  it('closes after a recent character is picked', () => {
    state.initialInput = SAMPLE_CHARACTER_SIMC;
    render(<SimSharedConfig />);
    fireEvent.click(screen.getByRole('button', { name: 'Change character' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pick recent' }));
    expect(exportBox()).not.toBeVisible();
  });

  it('shows the export while a tour points at it', () => {
    state.initialInput = SAMPLE_CHARACTER_SIMC;
    state.activeTour = 'top-gear';
    render(<SimSharedConfig />);
    expect(exportBox()).toBeVisible();
  });
});

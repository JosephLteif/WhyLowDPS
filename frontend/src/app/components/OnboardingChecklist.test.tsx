import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_CHARACTER_SIMC } from '../lib/sample-character';
import OnboardingChecklist from './OnboardingChecklist';

const checkCredentialsStatusMock = vi.fn();
const apiMocks = vi.hoisted(() => ({
  fetchJson: vi.fn(),
  fetchReadiness: vi.fn(),
  listCharacterProfiles: vi.fn(),
  listSims: vi.fn(),
}));
const authState = vi.hoisted(() => ({ lightMode: false }));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const setSimcInput = vi.hoisted(() => vi.fn());
const simState = vi.hoisted(() => ({ simcInput: '' }));
const push = vi.hoisted(() => vi.fn());
vi.mock('./SimContext', () => ({
  useSimContext: () => ({ simcInput: simState.simcInput, setSimcInput }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ lightMode: authState.lightMode, checkCredentialsStatus: checkCredentialsStatusMock }),
}));

vi.mock('../lib/api', () => ({
  API_URL: 'http://localhost:17384',
  fetchJson: apiMocks.fetchJson,
  listCharacterProfiles: apiMocks.listCharacterProfiles,
  listSims: apiMocks.listSims,
}));

vi.mock('../lib/readiness', () => ({
  fetchReadiness: apiMocks.fetchReadiness,
}));

describe('OnboardingChecklist', () => {
  beforeEach(() => {
    simState.simcInput = '';
    authState.lightMode = false;
    checkCredentialsStatusMock.mockReset();
    checkCredentialsStatusMock.mockResolvedValue({ globally_configured: false });
    apiMocks.fetchJson.mockReset();
    apiMocks.fetchJson.mockResolvedValue({ status: 'syncing' });
    apiMocks.fetchReadiness.mockReset();
    apiMocks.fetchReadiness.mockResolvedValue({
      status: 'attention',
      app: { mode: 'web', version: 'test', revision: 'test' },
      credentials: { configured: false },
      data: {
        status: 'ready',
        message: 'Game data is ready.',
        degraded: false,
        last_sync: null,
        required_missing: 0,
        optional_missing: 0,
        available: true,
      },
      simulation: { available: true },
    });
    apiMocks.listCharacterProfiles.mockReset();
    apiMocks.listCharacterProfiles.mockResolvedValue([]);
    apiMocks.listSims.mockReset();
    apiMocks.listSims.mockResolvedValue([]);
  });

  it('opens the relevant settings section for data and Blizzard setup', async () => {
    render(<OnboardingChecklist />);

    await waitFor(() =>
      expect(screen.getByText('Finish setting up WhyLowDPS')).toBeInTheDocument()
    );

    expect(screen.getByRole('link', { name: /game data is ready/i })).toHaveAttribute(
      'href',
      '/settings?tab=data'
    );
    expect(
      screen.getByRole('link', { name: /add blizzard api credentials/i })
    ).toHaveAttribute('href', '/settings?tab=integrations');
  });

  it('starts a first sim with a sample character', async () => {
    render(<OnboardingChecklist />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try a sample character' }));

    expect(setSimcInput).toHaveBeenCalledWith(expect.stringContaining('Sample Mage'));
    expect(push).toHaveBeenCalledWith('/top-gear');
  });

  it('stops offering a sample once a character is loaded', async () => {
    simState.simcInput = SAMPLE_CHARACTER_SIMC;
    render(<OnboardingChecklist />);
    await screen.findByText('Finish setting up WhyLowDPS');
    expect(screen.queryByRole('button', { name: 'Try a sample character' })).not.toBeInTheDocument();
  });

  it('goes away after the first sim without Battle.net', async () => {
    authState.lightMode = true;
    apiMocks.listSims.mockResolvedValue([{ id: 'sim-1', status: 'done' }]);
    const { container } = render(<OnboardingChecklist />);
    await waitFor(() => expect(apiMocks.listSims).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByText('Finish setting up WhyLowDPS')).not.toBeInTheDocument();
  });

  it('keeps the setup open when the only sim failed', async () => {
    authState.lightMode = true;
    apiMocks.listSims.mockResolvedValue([{ id: 'sim-1', status: 'failed' }]);
    render(<OnboardingChecklist />);
    expect(await screen.findByText('1 of 3 steps complete.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try a sample character' })).toBeInTheDocument();
  });

  it('hides unavailable credential setup in Light mode and counts only applicable steps', async () => {
    authState.lightMode = true;
    render(<OnboardingChecklist />);

    await waitFor(() =>
      expect(screen.getByText('Finish setting up WhyLowDPS')).toBeInTheDocument()
    );

    expect(screen.getByText('1 of 3 steps complete.')).toBeInTheDocument();
    expect(screen.queryByText('Add Blizzard API credentials')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /game data is ready/i })).toHaveAttribute(
      'href',
      '/quick-sim'
    );
  });
});

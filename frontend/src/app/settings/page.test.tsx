import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './page';

const mocks = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  fetchJson: vi.fn(),
  setThreads: vi.fn(),
  auth: {
    user: null as { role: string } | null,
    loading: false,
    lightMode: true,
    disableLightMode: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }));
vi.mock('../components/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('../components/SimContext', () => ({
  useSimContext: () => ({
    threads: 4,
    setThreads: mocks.setThreads,
    simTimeoutSeconds: 7200,
    setSimTimeoutSeconds: vi.fn(),
    simIdleTimeoutSeconds: 600,
    setSimIdleTimeoutSeconds: vi.fn(),
    maxCombinations: 500,
    setMaxCombinations: vi.fn(),
    autoClipboardPasteSimc: false,
    setAutoClipboardPasteSimc: vi.fn(),
    dataCacheRefreshMinutes: 0,
    setDataCacheRefreshMinutes: vi.fn(),
  }),
}));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  fetchJson: mocks.fetchJson,
}));

const userConfigCalls = () =>
  mocks.fetchJson.mock.calls.filter(([url]) => String(url).includes('/api/user/config'));

describe('Settings without Battle.net', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/settings');
    mocks.auth = { user: null, loading: false, lightMode: true, disableLightMode: vi.fn() };
    mocks.fetchJson.mockResolvedValue({});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ threads: 8 }) })
    );
  });

  it('opens, and leaves the account settings on the server alone', async () => {
    render(<SettingsPage />);
    expect(await screen.findByText('Simulation Performance')).toBeInTheDocument();
    expect(await screen.findByText('4/8')).toBeInTheDocument();
    // Longer than the delay before a changed setting is saved.
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(userConfigCalls()).toHaveLength(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mocks.router.replace).not.toHaveBeenCalledWith('/');
  });

  it('explains that integrations need an account and offers to connect', async () => {
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Integrations' }));
    expect(
      screen.getByRole('heading', { name: 'Integrations need Battle.net' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Battle.net' }));
    expect(mocks.auth.disableLightMode).toHaveBeenCalledOnce();
  });

  it('still sends signed-out visitors back when they have not chosen to skip Battle.net', async () => {
    mocks.auth = { ...mocks.auth, lightMode: false };
    render(<SettingsPage />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith('/'));
  });

  it('loads saved settings from the server when signed in', async () => {
    mocks.auth = { ...mocks.auth, user: { role: 'member' }, lightMode: false };
    mocks.fetchJson.mockResolvedValue({ sim_threads: '6' });
    render(<SettingsPage />);
    await waitFor(() => expect(mocks.setThreads).toHaveBeenCalledWith(6));
  });
});

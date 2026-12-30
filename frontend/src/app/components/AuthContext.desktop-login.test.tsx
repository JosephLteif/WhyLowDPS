import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const mocks = vi.hoisted(() => ({
  fetchJson: vi.fn(),
  invoke: vi.fn(),
  isNetworkUnavailableError: vi.fn(),
  setSessionToken: vi.fn(),
  randomUUID: vi.fn(),
  saveBlizzardCredentialProfile: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  API_URL: 'http://localhost:17384',
  LAN_ACCESS_REQUIRED_STORAGE_KEY: 'whylowdps_lan_access_required',
  LAN_ACCESS_REVOKED_EVENT: 'whylowdps-lan-access-revoked',
  fetchJson: mocks.fetchJson,
  isDesktop: true,
  isHostedPrivate: false,
  isLanBrowser: vi.fn(() => false),
  isNetworkUnavailableError: mocks.isNetworkUnavailableError,
  saveBlizzardCredentialProfile: mocks.saveBlizzardCredentialProfile,
  setSessionToken: mocks.setSessionToken,
  switchBrowserUserScope: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: mocks.invoke,
}));

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe('AuthContext desktop login', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    mocks.fetchJson.mockRejectedValue(new Error('unauthorized'));
    mocks.isNetworkUnavailableError.mockImplementation((error: any) => error?.status === 0);
    mocks.invoke.mockReturnValue(new Promise(() => {}));
    mocks.saveBlizzardCredentialProfile.mockResolvedValue({ id: 'saved-profile-123' });
    mocks.randomUUID.mockReturnValue('flow-123');
    vi.stubGlobal('fetch', vi.fn());
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: { ...globalThis.crypto, randomUUID: mocks.randomUUID },
    });
  });

  it('does not wait for the desktop auth window command to resolve', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));

    const loginPromise = result.current.login('client-id', 'client-secret');
    const outcome = await Promise.race([
      loginPromise.then(() => 'resolved'),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
    ]);

    expect(outcome).toBe('resolved');
    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledWith('open_auth_window', {
        url: 'http://localhost:17384/api/auth/bnet/login?flow_id=flow-123&credential_id=saved-profile-123',
      });
    });
    expect(mocks.saveBlizzardCredentialProfile).toHaveBeenCalledWith({
      name: 'Login credentials',
      client_id: 'client-id',
      client_secret: 'client-secret',
    });
  });

  it('restores the desktop full-mode preference when webview storage is missing', async () => {
    mocks.invoke.mockImplementation((command: string) => {
      if (command === 'get_light_mode_preference') return Promise.resolve({ light_mode: false });
      if (command === 'load_session_token') return Promise.resolve(null);
      return Promise.resolve();
    });
    mocks.fetchJson.mockResolvedValue({
      id: 'local-guest',
      battletag: 'Local Guest',
      role: 'member',
      guest: true,
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.lightMode).toBe(false);
    expect(localStorage.getItem('whylowdps_full_mode')).toBe('1');
  });

  it('passes saved credential profile id to desktop auth login', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));

    await result.current.login(undefined, undefined, 'profile-123');

    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledWith('open_auth_window', {
        url: 'http://localhost:17384/api/auth/bnet/login?flow_id=flow-123&credential_id=profile-123',
      });
    });
  });

  it('requests Battle.net account selection when switching accounts', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));

    await result.current.login(undefined, undefined, undefined, true);

    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledWith('open_auth_window', {
        url: 'http://localhost:17384/api/auth/bnet/login?flow_id=flow-123&force_account_selection=true',
      });
    });
  });

  describe('session restore at startup', () => {
    const member = { id: 'user-1', battletag: 'Tester#1', role: 'member', guest: false };
    const guest = { id: 'local-guest', battletag: 'Local Guest', role: 'member', guest: true };
    const backendDown = () => Object.assign(new Error('Backend not reachable'), { status: 0 });

    const mockInvoke = (loadToken: () => Promise<string | null>) =>
      mocks.invoke.mockImplementation((command: string) => {
        if (command === 'get_light_mode_preference') return Promise.resolve({ light_mode: null });
        if (command === 'load_session_token') return loadToken();
        return Promise.resolve();
      });

    it('keeps loading until the backend starts, then signs the saved session in', async () => {
      mockInvoke(() => Promise.resolve('saved-token'));
      let backendUp = false;
      mocks.fetchJson.mockImplementation(() =>
        backendUp ? Promise.resolve(member) : Promise.reject(backendDown())
      );

      const { result } = renderHook(() => useAuth(), { wrapper });

      await waitFor(() => expect(result.current.waitingForBackend).toBe(true));
      expect(result.current.loading).toBe(true);
      expect(result.current.user).toBeNull();

      backendUp = true;
      await waitFor(() => expect(result.current.user).toEqual(member), { timeout: 3000 });
      expect(result.current.loading).toBe(false);
      expect(result.current.waitingForBackend).toBe(false);
      expect(mocks.setSessionToken).not.toHaveBeenCalledWith(null);
    });

    it('stops checking the session after unmount', async () => {
      mockInvoke(() => Promise.resolve('saved-token'));
      mocks.fetchJson.mockRejectedValue(backendDown());

      const { result, unmount } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.waitingForBackend).toBe(true));
      unmount();
      const calls = mocks.fetchJson.mock.calls.length;
      await new Promise((resolve) => setTimeout(resolve, 1200));

      expect(mocks.fetchJson.mock.calls.length).toBe(calls);
    });

    it('signs in when the saved token arrives during a check that was sent without it', async () => {
      let resolveToken: (token: string) => void = () => {};
      mockInvoke(() => new Promise((resolve) => (resolveToken = resolve)));
      let token: string | null = null;
      mocks.setSessionToken.mockImplementation((value: string | null) => (token = value));
      let answerFirstCheck: (value: unknown) => void = () => {};
      mocks.fetchJson
        .mockImplementationOnce(() => new Promise((resolve) => (answerFirstCheck = resolve)))
        .mockImplementation(() => Promise.resolve(token ? member : guest));

      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(mocks.fetchJson).toHaveBeenCalledTimes(1));

      await act(async () => resolveToken('saved-token'));
      await act(async () => answerFirstCheck(guest));

      await waitFor(() => expect(result.current.user).toEqual(member));
      expect(result.current.lightMode).toBe(false);
    });

    it('does not skip Battle.net for a guest answer while the saved token is still loading', async () => {
      let resolveToken: (token: string) => void = () => {};
      mockInvoke(() => new Promise((resolve) => (resolveToken = resolve)));
      let token: string | null = null;
      mocks.setSessionToken.mockImplementation((value: string | null) => (token = value));
      mocks.fetchJson.mockImplementation(() => Promise.resolve(token ? member : guest));

      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.lightMode).toBe(false);

      await act(async () => resolveToken('saved-token'));
      await waitFor(() => expect(result.current.user).toEqual(member));
    });
  });
});

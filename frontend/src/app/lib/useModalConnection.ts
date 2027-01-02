import { useCallback, useEffect, useState } from 'react';
import { API_URL, fetchJson } from './api';
import { SIMC_CHECK_MS, type ModalSimc } from './modal-estimate';

const SETUP_CHECK_MS = 1000;

export interface ModalSetupProgress {
  state: 'running' | 'done' | 'failed';
  /** The step that runs, or that failed. */
  step: 'tools' | 'sign_in' | 'worker' | 'key' | 'check';
  detail: string | null;
  sign_in_url: string | null;
  sign_in_code: string | null;
  error: string | null;
}

export type ModalStatus =
  | { available: false }
  | {
      available: true;
      path: string | null;
      file_exists: boolean;
      problems: string[];
      monthly_cap_usd: number;
      spent_usd: number;
      /** Null until an account is connected. */
      simc: ModalSimc | null;
      /** The guided setup that runs, or the last one. */
      setup?: ModalSetupProgress | null;
      opened?: boolean;
    };

export type ModalMessage = { type: 'success' | 'error' | 'info'; text: string } | null;

export const postModal = <T>(path: string, body: object = {}) =>
  fetchJson<T>(`${API_URL}/api/modal/${path}`, { method: 'POST', body: JSON.stringify(body) });

export const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

/** The user's Modal account on this PC, and the guided setup that connects it. Asks nothing while not active. */
export function useModalConnection(active = true) {
  const [status, setStatus] = useState<ModalStatus | null>(null);
  const [busy, setBusy] = useState<'setup' | 'file' | 'test' | null>(null);
  const [message, setMessage] = useState<ModalMessage>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchJson<ModalStatus>(`${API_URL}/api/modal`));
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Could not load the Modal settings.') });
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    // The user signs in or fills in the file in another window, then comes back here.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [active, refresh]);

  const setup = (status?.available && status.setup) || null;
  const settingUp = setup?.state === 'running';
  const updating = status?.available && status.simc?.state === 'updating';
  const checkEvery = settingUp ? SETUP_CHECK_MS : updating ? SIMC_CHECK_MS : null;
  useEffect(() => {
    if (!active || !checkEvery) return;
    const timer = setInterval(() => void refresh(), checkEvery);
    return () => clearInterval(timer);
  }, [active, checkEvery, refresh]);

  const runSetup = async (path: 'setup' | 'setup/cancel') => {
    setBusy('setup');
    setMessage(null);
    try {
      setStatus(await postModal<ModalStatus>(path));
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Could not start the setup.') });
    } finally {
      setBusy(null);
    }
  };

  /** Also lets a failed SimC update start again. */
  const test = async () => {
    setBusy('test');
    setMessage(null);
    try {
      await postModal('test');
      setMessage({ type: 'success', text: 'Connected. Modal accepted your token.' });
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Modal could not be reached.') });
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const filledIn = status?.available === true && status.problems.length === 0;
  const failed = setup?.state === 'failed';
  return {
    status,
    setStatus,
    busy,
    setBusy,
    message,
    setMessage,
    refresh,
    runSetup,
    test,
    setup,
    settingUp,
    failed,
    filledIn,
    connected: filledIn && !failed && !settingUp,
  };
}

export type ModalConnection = ReturnType<typeof useModalConnection>;

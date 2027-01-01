'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_URL, fetchJson } from '../../lib/api';

type ModalStatus =
  | { available: false }
  | {
      available: true;
      path: string | null;
      file_exists: boolean;
      problems: string[];
      monthly_cap_usd: number;
      spent_usd: number;
      opened?: boolean;
    };

type Message = { type: 'success' | 'error' | 'info'; text: string } | null;

const post = <T,>(path: string) =>
  fetchJson<T>(`${API_URL}/api/modal/${path}`, { method: 'POST', body: '{}' });

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const MESSAGE_COLOR = {
  success: 'text-emerald-300',
  error: 'text-red-300',
  info: 'text-zinc-300',
};

export default function ModalSettingsSection() {
  const [status, setStatus] = useState<ModalStatus | null>(null);
  const [busy, setBusy] = useState<'connect' | 'test' | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchJson<ModalStatus>(`${API_URL}/api/modal`));
    } catch (error) {
      setMessage({
        type: 'error',
        text: errorText(error, 'Could not load the Modal settings.'),
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
    // The user fills in the file in another window, then comes back here.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const connect = async () => {
    setBusy('connect');
    setMessage(null);
    try {
      const next = await post<ModalStatus>('connect');
      setStatus(next);
      if (next.available && !next.opened) {
        setMessage({ type: 'info', text: `Open this file yourself to fill it in: ${next.path}` });
      }
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Could not create the file.') });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    setMessage(null);
    try {
      await post('test');
      setMessage({ type: 'success', text: 'Connected. Modal accepted your token.' });
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Modal could not be reached.') });
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  if (status && !status.available) {
    return (
      <section className="border-border/70 bg-surface rounded-lg border px-4 py-4">
        <h2 className="text-sm font-semibold text-zinc-200">Modal</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Modal can only be set up on the PC that runs WhyLowDps.
        </p>
      </section>
    );
  }

  const filledIn = status?.problems.length === 0;
  return (
    <section className="border-border/70 bg-surface space-y-4 rounded-lg border px-4 py-4">
      <div>
        <h2 className="text-sm font-semibold text-zinc-200">Modal</h2>
        <p className="mt-1 max-w-2xl text-xs text-zinc-400">
          Run big Drop Finder sims on rented computers, in your own Modal account. Modal charges you
          for the time they run.
        </p>
      </div>

      <ol className="max-w-2xl list-decimal space-y-1 pl-4 text-xs text-zinc-300">
        <li>
          Create a token on Modal&apos;s{' '}
          <a
            href="https://modal.com/settings/proxy-auth-tokens"
            target="_blank"
            rel="noopener noreferrer"
            className="text-gold underline"
          >
            Proxy tokens page
          </a>
          .
        </li>
        <li>
          Press the button below. WhyLowDps creates a private file on this PC and opens it. Paste
          the token and your worker&apos;s address there, and save.
        </li>
        <li>Come back here and test the connection.</li>
      </ol>

      {status && (
        <div className="space-y-1 text-xs text-zinc-400">
          {status.file_exists && status.path && (
            <p>
              File: <span className="font-mono text-zinc-300">{status.path}</span>
            </p>
          )}
          <p>
            Used this month: about ${status.spent_usd.toFixed(2)} of $
            {status.monthly_cap_usd.toFixed(2)}
          </p>
          {status.file_exists &&
            status.problems.map((problem) => (
              <p key={problem} className="text-amber-200">
                {problem}
              </p>
            ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void connect()}
          disabled={!status || busy !== null}
          className="bg-gold/10 text-gold hover:bg-gold/20 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {status?.file_exists ? 'Open connection file' : 'Connect Modal'}
        </button>
        <button
          type="button"
          onClick={() => void test()}
          disabled={!filledIn || busy !== null}
          className="rounded-lg border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/10 disabled:opacity-50"
        >
          {busy === 'test' ? 'Testing...' : 'Test connection'}
        </button>
        {message && (
          <p
            role={message.type === 'error' ? 'alert' : 'status'}
            className={`text-xs ${MESSAGE_COLOR[message.type]}`}
          >
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}

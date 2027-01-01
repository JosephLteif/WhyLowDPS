'use client';

import { useCallback, useEffect, useState } from 'react';
import { limitResetDate, SIMC_CHECK_MS, type ModalSimc } from '../../lib/modal-estimate';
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
      /** Null until an account is connected. */
      simc: ModalSimc | null;
      opened?: boolean;
    };

type Message = { type: 'success' | 'error' | 'info'; text: string } | null;

const post = <T,>(path: string, body: object = {}) =>
  fetchJson<T>(`${API_URL}/api/modal/${path}`, { method: 'POST', body: JSON.stringify(body) });

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const MESSAGE_COLOR = {
  success: 'text-emerald-300',
  error: 'text-red-300',
  info: 'text-zinc-300',
};

function MessageText({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p
      role={message.type === 'error' ? 'alert' : 'status'}
      className={`text-xs ${MESSAGE_COLOR[message.type]}`}
    >
      {message.text}
    </p>
  );
}

function MonthlyLimit({
  spent,
  cap,
  onSaved,
}: {
  spent: number;
  cap: number;
  onSaved: (status: ModalStatus) => void;
}) {
  // Null until the user types, so a change in the file still shows up.
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const left = cap - spent;

  const save = async () => {
    const value = draft ?? String(cap);
    const amount = Number(value);
    if (!value.trim() || !(amount >= 0)) {
      setMessage({ type: 'error', text: 'Enter an amount of 0 or more.' });
      return;
    }
    setSaving(true);
    try {
      onSaved(await post<ModalStatus>('limit', { monthly_cap_usd: amount }));
      setDraft(null);
      setMessage({
        type: 'success',
        text: `Saved. WhyLowDps stops using Modal at $${amount.toFixed(2)} a month.`,
      });
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Could not save the limit.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="max-w-xl">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-sm text-zinc-100 tabular-nums">
            ${spent.toFixed(2)} of ${cap.toFixed(2)} used this month
          </p>
          <p className={`text-xs ${left > 0 ? 'text-zinc-300' : 'text-amber-200'}`}>
            {left > 0
              ? `$${left.toFixed(2)} left`
              : `Limit reached. It starts over on ${limitResetDate()}.`}
          </p>
        </div>
        <div className="bg-surface-3 mt-2 h-1.5 overflow-hidden rounded-full" aria-hidden>
          <div
            className="bg-gold h-full"
            style={{ width: `${cap > 0 ? Math.min(100, (spent / cap) * 100) : 100}%` }}
          />
        </div>
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label htmlFor="modal-limit" className="label-text">
          Monthly limit in dollars
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="modal-limit"
            type="number"
            min={0}
            step={1}
            value={draft ?? String(cap)}
            onChange={(event) => {
              setDraft(event.target.value);
              setMessage(null);
            }}
            className="field-sm w-28"
          />
          <button type="submit" disabled={saving} className="btn-sm">
            {saving ? 'Saving…' : 'Save limit'}
          </button>
          <MessageText message={message} />
        </div>
        <p className="mt-2 max-w-xl text-xs text-zinc-400">
          Costs are estimates at Modal&apos;s list price. Modal charges your card for anything above
          the free credits in your account.
        </p>
      </form>
    </div>
  );
}

function SimcVersion({ simc }: { simc: ModalSimc }) {
  const version = simc.pc ? ` (${simc.pc})` : '';
  const text = {
    ready: `Modal has the same SimC version as this PC${version}.`,
    updating: `Modal is getting the SimC version of this PC${version}. This takes a few minutes.`,
    limit: `Modal needs the SimC version of this PC${version}, but the monthly limit leaves no room for it.`,
    failed: `Modal could not get the SimC version of this PC${version}. ${simc.error ?? ''}`.trim(),
  }[simc.state];
  const problem = simc.state === 'limit' || simc.state === 'failed';
  return (
    <div className="max-w-xl space-y-1 text-xs">
      <p role="status" className={problem ? 'text-amber-200' : 'text-zinc-300'}>
        {text}
      </p>
      {problem && simc.usable && (
        <p className="text-zinc-300">
          Modal still works with its older version, whose DPS can differ a little.
        </p>
      )}
      <p className="text-zinc-400">
        WhyLowDps updates SimC on Modal when the version on this PC changes. Each update costs about
        $0.05 and counts toward your limit.
      </p>
    </div>
  );
}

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

  const updating = status?.available && status.simc?.state === 'updating';
  useEffect(() => {
    if (!updating) return;
    const timer = setInterval(() => void refresh(), SIMC_CHECK_MS);
    return () => clearInterval(timer);
  }, [updating, refresh]);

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

      {!filledIn && (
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
      )}

      {status && (
        <div className="space-y-1 text-xs text-zinc-400">
          {status.file_exists && status.path && (
            <p>
              File: <span className="font-mono text-zinc-300">{status.path}</span>
            </p>
          )}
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
        <MessageText message={message} />
      </div>

      {status?.available && status.simc && <SimcVersion simc={status.simc} />}
      {filledIn && status?.available && (
        <MonthlyLimit spent={status.spent_usd} cap={status.monthly_cap_usd} onSaved={setStatus} />
      )}
    </section>
  );
}

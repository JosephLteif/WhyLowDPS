'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { limitResetDate, SIMC_CHECK_MS, type ModalSimc } from '../../lib/modal-estimate';
import { API_URL, fetchJson } from '../../lib/api';
import ModalIcon from '../../components/shared/ModalIcon';
import { ModalCosts, ModalSetupSteps, type ModalSetupProgress } from './ModalSetup';

const SETUP_CHECK_MS = 1000;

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
      /** The guided setup that runs, or the last one. */
      setup?: ModalSetupProgress | null;
      opened?: boolean;
    };

type Message = { type: 'success' | 'error' | 'info'; text: string } | null;

const post = <T,>(path: string, body: object = {}) =>
  fetchJson<T>(`${API_URL}/api/modal/${path}`, { method: 'POST', body: JSON.stringify(body) });

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const SECONDARY_BUTTON =
  'rounded-lg border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/10 disabled:opacity-50';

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

function ConnectionRow(props: {
  title: string;
  text: string;
  button: string;
  onClick: () => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm text-zinc-100">{props.title}</p>
        <p className="mt-0.5 text-xs text-zinc-400">{props.text}</p>
        {props.children}
      </div>
      <button type="button" onClick={props.onClick} disabled={props.disabled} className="btn-sm">
        {props.button}
      </button>
    </div>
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
          Costs are estimates at Modal&apos;s list price.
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
  const [busy, setBusy] = useState<'setup' | 'file' | 'test' | null>(null);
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

  const setup = (status?.available && status.setup) || null;
  const settingUp = setup?.state === 'running';
  useEffect(() => {
    if (!settingUp) return;
    const timer = setInterval(() => void refresh(), SETUP_CHECK_MS);
    return () => clearInterval(timer);
  }, [settingUp, refresh]);

  const runSetup = async (path: 'setup' | 'setup/cancel') => {
    setBusy('setup');
    setMessage(null);
    try {
      setStatus(await post<ModalStatus>(path));
    } catch (error) {
      setMessage({ type: 'error', text: errorText(error, 'Could not start the setup.') });
    } finally {
      setBusy(null);
    }
  };

  const openFile = async () => {
    setBusy('file');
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
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <ModalIcon className="h-5 w-5" />
          Faster sims with Modal
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Modal can only be set up on the PC that runs WhyLowDps.
        </p>
      </section>
    );
  }

  const filledIn = status?.problems.length === 0;
  const failed = setup?.state === 'failed';
  const connected = filledIn && !failed && !settingUp;
  return (
    <section className="border-border/70 bg-surface space-y-4 rounded-lg border px-4 py-4">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <ModalIcon className="h-5 w-5" />
          Faster sims with Modal
        </h2>
        <p className="mt-1 max-w-2xl text-xs text-zinc-400">
          Run big sims on fast rented computers and keep your PC free.{' '}
          <a
            href="https://modal.com/pricing"
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-200 underline"
          >
            Modal
          </a>{' '}
          currently includes $30 of computing each month on its free plan, enough for well over 100
          big sims. You need to add a card on Modal&apos;s site, and Modal charges it for anything
          above that. You choose where each sim runs when you start it.
        </p>
      </div>

      {status && (!filledIn || settingUp || failed) && (
        <>
          <p role="status" className="text-sm text-zinc-100">
            {settingUp
              ? 'Connecting your Modal account. You can leave this page, it continues.'
              : failed
                ? 'Connecting stopped. Nothing on this PC changed.'
                : 'What happens when you connect:'}
          </p>
          <ModalSetupSteps setup={settingUp || failed ? setup : null} />
          <ModalCosts cap={status.monthly_cap_usd} />
        </>
      )}
      {setup?.state === 'done' && filledIn && (
        <p role="status" className="max-w-2xl text-xs text-emerald-300">
          Your Modal account is connected. The temporary tools were deleted, and WhyLowDps gave up
          its access to the rest of your account.
        </p>
      )}

      {!connected && (
        <div className="flex flex-wrap items-center gap-3">
          {settingUp ? (
            <button
              type="button"
              onClick={() => void runSetup('setup/cancel')}
              disabled={busy !== null}
              className={SECONDARY_BUTTON}
            >
              Cancel
            </button>
          ) : (
            <>
              {(!filledIn || failed) && (
                <button
                  type="button"
                  onClick={() => void runSetup('setup')}
                  disabled={!status || busy !== null}
                  className="btn-modal px-5 py-2.5 text-sm"
                >
                  {!failed && <ModalIcon />}
                  {failed ? 'Try again' : 'Connect Modal'}
                </button>
              )}
              {failed && (
                <button
                  type="button"
                  onClick={() => void runSetup('setup/cancel')}
                  disabled={busy !== null}
                  className={SECONDARY_BUTTON}
                >
                  Close
                </button>
              )}
            </>
          )}
          <MessageText message={message} />
        </div>
      )}

      {status && status.available && status.simc && !settingUp && (
        <SimcVersion simc={status.simc} />
      )}
      {filledIn && status?.available && (
        <MonthlyLimit spent={status.spent_usd} cap={status.monthly_cap_usd} onSaved={setStatus} />
      )}

      {connected && status?.available && (
        <div className="border-border/70 max-w-2xl border-t pt-4">
          <h3 className="text-sm font-semibold text-zinc-200">Connection</h3>
          <div className="divide-border/70 divide-y">
            <ConnectionRow
              title="Test the connection"
              text="Checks that Modal accepts the key of this PC. No sim runs."
              button={busy === 'test' ? 'Testing...' : 'Test connection'}
              onClick={() => void test()}
              disabled={busy !== null}
            />
            <ConnectionRow
              title="Reconnect or switch account"
              text="Sign in on Modal again to use another account, or when the connection stopped working."
              button="Connect again"
              onClick={() => void runSetup('setup')}
              disabled={busy !== null}
            />
            <ConnectionRow
              title="Connection file"
              text="Holds the address and key of your Modal app. You normally never need to open it."
              button="Open file"
              onClick={() => void openFile()}
              disabled={busy !== null}
            >
              {status.path && (
                <p className="mt-1 font-mono text-xs break-all text-zinc-400">{status.path}</p>
              )}
            </ConnectionRow>
          </div>
          <MessageText message={message} />
        </div>
      )}

      {status && !filledIn && !settingUp && (
        <details className="max-w-2xl text-xs text-zinc-300">
          <summary className="cursor-pointer text-zinc-400 hover:text-zinc-200">
            Set it up by hand instead
          </summary>
          <div className="mt-3 space-y-3">
            <p>
              The address of your worker and its key are in a private file on this PC. To fill it in
              yourself, deploy the worker with Python and create a token on Modal&apos;s{' '}
              <a
                href="https://modal.com/settings/proxy-auth-tokens"
                target="_blank"
                rel="noopener noreferrer"
                className="text-gold underline"
              >
                Proxy tokens page
              </a>
              .
            </p>
            {status.file_exists && status.path && (
              <p>
                File: <span className="font-mono break-all">{status.path}</span>
              </p>
            )}
            {status.file_exists &&
              status.problems.map((problem) => (
                <p key={problem} className="text-amber-200">
                  {problem}
                </p>
              ))}
            <button
              type="button"
              onClick={() => void openFile()}
              disabled={busy !== null}
              className="btn-sm"
            >
              {status.file_exists ? 'Open connection file' : 'Create connection file'}
            </button>
          </div>
        </details>
      )}
    </section>
  );
}

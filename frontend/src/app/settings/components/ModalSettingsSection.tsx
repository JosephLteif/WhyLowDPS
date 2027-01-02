'use client';

import type { ReactNode } from 'react';
import { MonthlyLimit, SimcVersion } from '../../components/ModalAccount';
import { ModalConnectSteps, ModalIntro, ModalMessageText } from '../../components/ModalSetup';
import ModalIcon from '../../components/shared/ModalIcon';
import {
  errorText,
  postModal,
  useModalConnection,
  type ModalStatus,
} from '../../lib/useModalConnection';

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

export default function ModalSettingsSection() {
  const connection = useModalConnection();
  const { status, setStatus, busy, setBusy, message, setMessage, runSetup, test } = connection;
  const { setup, settingUp, filledIn, connected } = connection;

  const openFile = async () => {
    setBusy('file');
    setMessage(null);
    try {
      const next = await postModal<ModalStatus>('connect');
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

  return (
    <section className="border-border/70 bg-surface space-y-4 rounded-lg border px-4 py-4">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <ModalIcon className="h-5 w-5" />
          Faster sims with Modal
        </h2>
        <ModalIntro />
      </div>

      {!connected && <ModalConnectSteps connection={connection} />}
      {setup?.state === 'done' && filledIn && (
        <p role="status" className="max-w-2xl text-xs text-emerald-300">
          Your Modal account is connected. The temporary tools were deleted, and WhyLowDps gave up
          its access to the rest of your account.
        </p>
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
          <ModalMessageText message={message} />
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

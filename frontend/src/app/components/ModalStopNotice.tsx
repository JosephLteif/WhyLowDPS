'use client';

import Link from 'next/link';
import { useState } from 'react';
import { API_URL, fetchJson } from '../lib/api';

export interface ModalStop {
  reason: 'limit' | 'account_limit' | 'unavailable';
  message: string;
}

interface ModalStopNoticeProps {
  stop: ModalStop;
  /** Starts the same sim again. `resume` uses what Modal already finished. */
  onRerun: (how: { runOn?: 'pc'; resume?: boolean }) => void;
  rerunning: boolean;
  error: string;
}

const TITLES = {
  limit: 'Stopped at your Modal limit',
  account_limit: 'Modal blocked this sim',
  unavailable: 'This sim could not run on Modal',
};

/** Shown in place of results when a sim on Modal ended before it had any. */
export default function ModalStopNotice({ stop, onRerun, rerunning, error }: ModalStopNoticeProps) {
  const [limit, setLimit] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const busy = rerunning || saving;
  const secondary = 'btn-outline min-h-11 px-4 py-2 text-sm';

  const askForLimit = async () => {
    setProblem('');
    try {
      const status = await fetchJson<{ monthly_cap_usd?: number }>(`${API_URL}/api/modal`);
      setLimit(String((status.monthly_cap_usd ?? 0) + 5));
    } catch {
      setLimit('');
    }
  };

  const saveAndContinue = async () => {
    const amount = Number(limit);
    if (!limit?.trim() || !(amount >= 0)) {
      setProblem('Enter an amount of 0 or more.');
      return;
    }
    setSaving(true);
    setProblem('');
    try {
      await fetchJson(`${API_URL}/api/modal/limit`, {
        method: 'POST',
        body: JSON.stringify({ monthly_cap_usd: amount }),
      });
      onRerun({ resume: true });
    } catch (cause) {
      setProblem(
        cause instanceof Error && cause.message ? cause.message : 'Could not save the limit.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card border-amber-500/20 bg-amber-500/[0.03] p-6">
      <h1 className="text-lg font-semibold text-amber-300">{TITLES[stop.reason]}</h1>
      <div className="mt-1 max-w-2xl space-y-2 text-sm text-zinc-300">
        <p>{stop.message}</p>
        {stop.reason === 'account_limit' && (
          <p>
            This is the limit set on Modal&apos;s own site, not the one in WhyLowDps. Change it in
            your workspace settings there.
          </p>
        )}
        <p>There are no results, because not all items were fully compared.</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onRerun({ runOn: 'pc' })}
          disabled={busy}
          className="btn-primary min-h-11 px-4 text-sm"
        >
          {rerunning ? 'Starting…' : 'Run on this PC'}
        </button>
        {stop.reason === 'limit' ? (
          limit === null && (
            <button
              type="button"
              onClick={() => void askForLimit()}
              disabled={busy}
              className={secondary}
            >
              Raise limit and continue
            </button>
          )
        ) : (
          <>
            <button
              type="button"
              onClick={() => onRerun({ resume: true })}
              disabled={busy}
              className={secondary}
            >
              Try again on Modal
            </button>
            {stop.reason === 'account_limit' ? (
              <a
                href="https://modal.com/settings"
                target="_blank"
                rel="noopener noreferrer"
                className={secondary}
              >
                Open Modal settings
              </a>
            ) : (
              <Link href="/settings?tab=modal" className={secondary}>
                Check connection
              </Link>
            )}
          </>
        )}
      </div>
      {limit !== null && (
        <form
          noValidate
          className="mt-5"
          onSubmit={(event) => {
            event.preventDefault();
            void saveAndContinue();
          }}
        >
          <label htmlFor="modal-new-limit" className="label-text">
            New monthly limit in dollars
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="modal-new-limit"
              type="number"
              min={0}
              step={1}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              className="field-sm w-28"
            />
            <button type="submit" disabled={busy} className="btn-sm">
              {saving ? 'Saving…' : 'Save and continue'}
            </button>
          </div>
          <p className="mt-2 text-xs text-zinc-300">
            Parts of this sim that are finished are not paid for again.
          </p>
        </form>
      )}
      {(problem || error) && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {problem || error}
        </p>
      )}
    </div>
  );
}

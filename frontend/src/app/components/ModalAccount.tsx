import { useState } from 'react';
import { ModalMessageText } from './ModalSetup';
import { limitResetDate, type ModalSimc } from '../lib/modal-estimate';
import {
  errorText,
  postModal,
  type ModalMessage,
  type ModalStatus,
} from '../lib/useModalConnection';

export function MonthlyLimit({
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
  const [message, setMessage] = useState<ModalMessage>(null);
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
      onSaved(await postModal<ModalStatus>('limit', { monthly_cap_usd: amount }));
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
          <ModalMessageText message={message} />
        </div>
        <p className="mt-2 max-w-xl text-xs text-zinc-400">
          Costs are estimates at Modal&apos;s list price.
        </p>
      </form>
    </div>
  );
}

export function SimcVersion({ simc }: { simc: ModalSimc }) {
  const version = simc.pc ? ` (${simc.pc})` : '';
  const text = {
    ready: `Modal has the same SimC version as this PC${version}.`,
    updating: `Modal is getting the SimC version of this PC${version}. This can take a few minutes.`,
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
        WhyLowDps updates SimC on Modal when the version on this PC changes. This is usually free.
        For a version without a ready-made file, Modal builds SimC for about $0.05, which counts
        toward your limit.
      </p>
    </div>
  );
}

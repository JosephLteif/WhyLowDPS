'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { ModalConnection } from '../lib/useModalConnection';
import { MonthlyLimit, SimcVersion } from './ModalAccount';
import { ModalConnectSteps, ModalIntro, ModalMessageText } from './ModalSetup';
import ModalIcon from './shared/ModalIcon';

export type ModalView = 'connect' | 'limit' | 'simc';

/** A part of the Modal settings over the sim page, so what the user picked there stays. */
export default function ModalWindow({
  view,
  connection,
  onClose,
}: {
  view: ModalView;
  connection: ModalConnection;
  onClose: () => void;
}) {
  const { status, setStatus, connected, message, busy, test } = connection;
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
      }
      if (event.key !== 'Tab' || !ref.current) return;
      const all = ref.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input, [href]'
      );
      const at = document.activeElement;
      const inside = ref.current.contains(at) && at !== ref.current;
      const edge = event.shiftKey ? all[0] : all[all.length - 1];
      if (inside && at !== edge) return;
      event.preventDefault();
      (event.shiftKey ? all[all.length - 1] : all[0])?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      before?.focus();
    };
  }, []);

  const simc = status?.available ? status.simc : null;
  const back = (
    <button type="button" onClick={onClose} className="btn-primary px-5 py-2.5 text-sm">
      Back to your sim
    </button>
  );
  const limit = status?.available && (
    <MonthlyLimit spent={status.spent_usd} cap={status.monthly_cap_usd} onSaved={setStatus} />
  );
  let title = connected ? 'Modal is connected' : 'Faster sims with Modal';
  let content: ReactNode;
  if (!status) {
    content = message ? (
      <ModalMessageText message={message} />
    ) : (
      <p role="status" className="text-xs text-zinc-300">
        Loading…
      </p>
    );
  } else if (view === 'limit') {
    content = (
      <>
        {limit}
        {back}
      </>
    );
  } else if (view === 'simc') {
    content = (
      <>
        {simc && <SimcVersion simc={simc} />}
        {simc?.state === 'limit' && limit}
        <div className="flex flex-wrap items-center gap-3">
          {back}
          {simc?.state === 'failed' && (
            <button
              type="button"
              onClick={() => void test()}
              disabled={busy !== null}
              className="btn-sm"
            >
              {busy === 'test' ? 'Trying…' : 'Try again'}
            </button>
          )}
          {message?.type === 'error' && <ModalMessageText message={message} />}
        </div>
      </>
    );
  } else if (connected) {
    content = (
      <>
        <p role="status" className="text-sm text-zinc-300">
          {simc?.usable === false
            ? simc.state === 'updating'
              ? 'Modal is getting SimC now, which can take a few minutes. After that you can choose Modal or Both in the menu next to the run button.'
              : 'Modal could not get SimC yet. Settings > Faster Sims shows why.'
            : 'Choose Modal or Both in the menu next to the run button to run this sim there.'}{' '}
          Sims run on this PC until you choose otherwise.
        </p>
        {back}
      </>
    );
  } else {
    content = (
      <>
        <ModalIntro />
        <ModalConnectSteps connection={connection} inWindow onClose={onClose} />
      </>
    );
  }
  if (view === 'limit') title = 'Monthly Modal limit';
  if (view === 'simc') title = 'SimC on Modal';

  return createPortal(
    // The page can be one big form, and saving the limit here should not start its sim.
    <div
      onSubmit={(event) => event.stopPropagation()}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-black/70" aria-hidden onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="border-border bg-surface relative flex max-h-full w-full max-w-xl flex-col rounded-xl border shadow-2xl outline-none"
      >
        <div className="flex items-center gap-2 px-5 pt-4 pb-2">
          <ModalIcon className="h-5 w-5" />
          <h2 id={titleId} className="text-base font-semibold text-zinc-100">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 ml-auto flex size-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 pb-5">{content}</div>
      </div>
    </div>,
    document.body
  );
}

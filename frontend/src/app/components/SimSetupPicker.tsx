'use client';

import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { API_URL, BROWSER_USER_SCOPE_CHANGED_EVENT } from '../lib/api';
import {
  getAllAppDefaultOptions,
  getCharacterDefaultsKeyFromSimcInput,
} from '../lib/default-options';
import {
  emptiedLabels,
  isDungeonRoute,
  readCurrentValues,
  resolveSetup,
  sameValues,
  type SetupEnv,
  type SetupValues,
  unsavableLabels,
  writeValues,
} from '../lib/sim-setups';
import {
  addSimSetup,
  deleteSimSetup,
  loadSimSetups,
  MAX_SETUP_NAME_LENGTH,
  overwriteSimSetup,
  renameSimSetup,
  setActiveSimSetup,
  SIM_SETUPS_STORAGE_KEY,
  type SimSetup,
  type SimSetupList,
} from '../lib/sim-setups-store';
import { useConsumableOptions } from '../lib/useConsumableOptions';
import ConfirmModal from './ConfirmModal';
import { useSimContext } from './SimContext';
import { ExportSetupPanel, ImportSetupPanel } from './SimSetupTransfer';

const MULTI_SELECT_KEY = 'whylowdps_multi_consumables_enabled';
const DEFAULT_MAX_SCENARIOS = 10;
/** How long a click waits for the item lists before the setup is applied without checking them. */
const OPTIONS_WAIT_MS = 4000;

type Undo = { values: SetupValues; activeId: string | null; multiSelect: boolean };
type Applied = { name: string; notices: string[]; undo: Undo };
type Panel =
  | { kind: 'new' }
  | { kind: 'import' }
  | { kind: 'rename'; id: string }
  | { kind: 'export'; id: string };

// Outlives the page, so undo still works after looking at a result and coming back.
let lastApplied: Applied | null = null;
if (typeof window !== 'undefined') {
  // Also when no sim page is open, or the next user could undo to someone else's settings.
  window.addEventListener(BROWSER_USER_SCOPE_CHANGED_EVENT, () => {
    lastApplied = null;
  });
}

function isMultiSelectOn(): boolean {
  try {
    return localStorage.getItem(MULTI_SELECT_KEY) === 'true';
  } catch {
    return false;
  }
}

function setMultiSelect(on: boolean): void {
  try {
    localStorage.setItem(MULTI_SELECT_KEY, String(on));
    window.dispatchEvent(new CustomEvent('whylowdps-consumables-matrix-changed'));
  } catch {}
}

function NameForm({
  label,
  initial = '',
  onSubmit,
  onCancel,
}: {
  label: string;
  initial?: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const inputId = useId();
  const [name, setName] = useState(initial);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) onSubmit(name);
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-48">
        <label htmlFor={inputId} className="label-text">
          {label}
        </label>
        <input
          id={inputId}
          autoFocus
          value={name}
          maxLength={MAX_SETUP_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onCancel();
          }}
          placeholder="Raid boss"
          className="field-sm w-full"
        />
      </div>
      <button type="submit" disabled={!name.trim()} className="btn-sm">
        Save
      </button>
      <button type="button" onClick={onCancel} className="btn-sm">
        Cancel
      </button>
    </form>
  );
}

/** Saved sim settings that can be put back in one click. Character, gear and talents stay as is. */
export default function SimSetupPicker() {
  const ctx = useSimContext();
  const { simcInput, lockSingleConsumableOptions } = ctx;
  const { flasks, foods, potions, augments, tempEnchants, status } = useConsumableOptions();
  const [{ setups, activeId }, setList] = useState<SimSetupList>({ setups: [], activeId: null });
  const [maxScenarios, setMaxScenarios] = useState(DEFAULT_MAX_SCENARIOS);
  const [managing, setManaging] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);
  const [applied, setAppliedState] = useState<Applied | null>(null);
  const [error, setError] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);
  const manageId = useId();
  const manageRef = useRef<HTMLButtonElement>(null);
  const saveAsNewRef = useRef<HTMLButtonElement>(null);

  const setApplied = (next: Applied | null) => {
    lastApplied = next;
    setAppliedState(next);
  };

  useEffect(() => {
    const reload = () => setList(loadSimSetups());
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIM_SETUPS_STORAGE_KEY) reload();
    };
    const onUserChanged = () => {
      reload();
      setApplied(null);
      setPanel(null);
      setDeleteId(null);
      setConfirmSave(false);
      setWaitingId(null);
      setError('');
    };
    reload();
    setAppliedState(lastApplied);
    window.addEventListener('storage', onStorage);
    window.addEventListener(BROWSER_USER_SCOPE_CHANGED_EVENT, onUserChanged);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(BROWSER_USER_SCOPE_CHANGED_EVENT, onUserChanged);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/api/config`, { credentials: 'include' })
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled && Number.isFinite(data?.max_scenarios)) setMaxScenarios(data.max_scenarios);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const env = useMemo((): SetupEnv => {
    const tokens = (options: { token?: string; key: string }[]) =>
      status === 'ready' ? options.map((option) => option.token || option.key) : null;
    return {
      defaults: getAllAppDefaultOptions({
        characterKey: getCharacterDefaultsKeyFromSimcInput(simcInput),
      }),
      consumables: {
        flasks: tokens(flasks),
        foods: tokens(foods),
        potions: tokens(potions),
        augments: tokens(augments),
        tempEnchants: tokens(tempEnchants),
      },
      exportHasRoute: isDungeonRoute(simcInput),
      maxScenarios,
    };
  }, [status, flasks, foods, potions, augments, tempEnchants, simcInput, maxScenarios]);

  const activeSetup = setups.find((setup) => setup.id === activeId) ?? null;
  const current = readCurrentValues(ctx);
  const edited =
    activeSetup !== null &&
    status !== 'loading' &&
    !sameValues(resolveSetup(activeSetup.values, env).values, current);

  /** Runs a change to the saved list and shows why if it fails. */
  const change = (action: () => SimSetupList): boolean => {
    try {
      setList(action());
      setError('');
      return true;
    } catch (err) {
      const full = err instanceof DOMException;
      setError(
        full
          ? 'This could not be saved. The browser storage is full or turned off.'
          : err instanceof Error
            ? err.message
            : 'This could not be saved.'
      );
      return false;
    }
  };

  const applyNow = (setup: SimSetup) => {
    const { values, notices } = resolveSetup(setup.values, env);
    const multiSelect = isMultiSelectOn();
    // Going from one setup to the next without editing keeps the first undo, so the settings from
    // before any setup are never lost.
    const undo =
      applied && activeSetup && !edited ? applied.undo : { values: current, activeId, multiSelect };
    writeValues(ctx, values);
    if (multiSelect && !lockSingleConsumableOptions) {
      setMultiSelect(false);
      notices.push('Multi-select for consumables was turned off, so this setup is used.');
    }
    setApplied({ name: setup.name, notices, undo });
    change(() => setActiveSimSetup(setup.id));
  };

  const applyWaiting = useRef<() => void>(() => {});
  useEffect(() => {
    applyWaiting.current = () => {
      const setup = setups.find((entry) => entry.id === waitingId);
      setWaitingId(null);
      if (setup) applyNow(setup);
    };
  });
  useEffect(() => {
    if (!waitingId) return;
    const timer = window.setTimeout(
      () => applyWaiting.current(),
      status === 'loading' ? OPTIONS_WAIT_MS : 0
    );
    return () => window.clearTimeout(timer);
  }, [waitingId, status]);

  const undoApply = () => {
    if (!applied) return;
    const { undo } = applied;
    writeValues(ctx, undo.values);
    if (undo.multiSelect && !lockSingleConsumableOptions) setMultiSelect(true);
    setApplied(null);
    change(() => setActiveSimSetup(undo.activeId));
  };

  const save = (action: (values: SetupValues) => SimSetupList): boolean => {
    const tooLong = unsavableLabels(current);
    if (tooLong.length > 0) {
      setError(`This could not be saved. Too long: ${tooLong.join(', ')}.`);
      return false;
    }
    return change(() => action(current));
  };

  const closeDelete = useCallback(() => setDeleteId(null), []);
  const closeConfirmSave = useCallback(() => setConfirmSave(false), []);
  const closePanel = () => {
    // The focused field goes away, so keep the keyboard position close to it.
    if (panel) (panel.kind === 'new' ? saveAsNewRef : manageRef).current?.focus();
    setPanel(null);
    setError('');
  };
  // Fights are cleared once they are simmed, and SimC text after a restart.
  const emptied = activeSetup ? emptiedLabels(activeSetup.values, current) : [];
  const overwriteActive = () => {
    if (activeSetup) save((values) => overwriteSimSetup(activeSetup.id, values));
  };
  const openPanel = (next: Panel) => {
    setError('');
    setPanel(next);
  };

  const waiting = setups.find((setup) => setup.id === waitingId);
  const panelSetup =
    panel && 'id' in panel ? setups.find((setup) => setup.id === panel.id) : undefined;

  return (
    <section aria-label="Sim setups" className="card px-5 py-3 [&>*+*:not(:empty)]:mt-3">
      <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-48 flex-col sm:flex-row sm:items-baseline sm:gap-4">
          <h2 className="section-title shrink-0">Sim setup</h2>
          <p className="min-w-0 text-sm break-words text-zinc-300">
            {activeSetup
              ? activeSetup.name
              : setups.length > 0
                ? 'None in use'
                : 'Save your fight, buffs and consumables to use them again in one click.'}
            {edited && (
              <span className="bg-gold/10 text-2xs text-gold ml-2 rounded-md px-1.5 py-0.5 font-medium">
                Edited
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeSetup && edited && (
            <button
              type="button"
              onClick={() => (emptied.length > 0 ? setConfirmSave(true) : overwriteActive())}
              className="btn-sm"
            >
              Save
            </button>
          )}
          <button
            ref={saveAsNewRef}
            type="button"
            onClick={() => openPanel({ kind: 'new' })}
            className="btn-sm"
          >
            Save as new
          </button>
          <button
            ref={manageRef}
            type="button"
            onClick={() => {
              setManaging((open) => !open);
              if (panel?.kind !== 'new') closePanel();
            }}
            aria-expanded={managing}
            aria-controls={manageId}
            aria-label={managing ? 'Done managing setups' : 'Manage setups'}
            className="btn-sm"
          >
            {managing ? 'Done' : 'Manage'}
          </button>
        </div>
      </div>

      {setups.length > 0 && (
        <div
          role="group"
          aria-label="Apply a setup"
          className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto"
        >
          {setups.map((setup) => (
            <button
              key={setup.id}
              type="button"
              aria-pressed={setup.id === activeId}
              onClick={() => setWaitingId(setup.id)}
              className={`max-w-full truncate rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                setup.id === activeId
                  ? 'border-gold/40 bg-gold/[0.08] text-gold'
                  : 'border-border bg-surface-2 text-zinc-200 hover:border-zinc-500 hover:text-white'
              }`}
            >
              {setup.name}
            </button>
          ))}
        </div>
      )}

      {panel?.kind === 'new' && (
        <NameForm
          label="Name for the new setup"
          onSubmit={(name) => {
            if (save((values) => addSimSetup(name, values, { activate: true }))) closePanel();
          }}
          onCancel={closePanel}
        />
      )}

      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <div role="status">
        {waiting && status === 'loading' ? (
          <p className="text-sm text-zinc-300">Checking which items are available...</p>
        ) : (
          applied && (
            <div className="border-border/70 bg-surface-2/70 flex flex-wrap items-start gap-3 rounded-lg border px-3 py-2">
              <div className="min-w-0 flex-1 basis-48 space-y-1 text-sm break-words">
                <p className="text-zinc-100">Applied {applied.name}.</p>
                {applied.notices.map((notice) => (
                  <p key={notice} className="text-amber-300">
                    {notice}
                  </p>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={undoApply}
                  title="Go back to the settings you had before"
                  className="btn-sm"
                >
                  Undo
                </button>
                <button type="button" onClick={() => setApplied(null)} className="btn-sm">
                  Dismiss
                </button>
              </div>
            </div>
          )
        )}
      </div>

      <div id={manageId} hidden={!managing} className="border-border/70 space-y-3 border-t pt-3">
        {setups.length > 0 && (
          <ul className="space-y-2">
            {setups.map((setup) => (
              <li key={setup.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 basis-40 text-sm break-words text-zinc-100">
                  {setup.name}
                </span>
                <button
                  type="button"
                  onClick={() => openPanel({ kind: 'rename', id: setup.id })}
                  aria-label={`Rename ${setup.name}`}
                  className="btn-sm"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => openPanel({ kind: 'export', id: setup.id })}
                  aria-label={`Export ${setup.name}`}
                  className="btn-sm"
                >
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteId(setup.id)}
                  aria-label={`Delete ${setup.name}`}
                  className="btn-sm"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}

        {panel?.kind === 'rename' && panelSetup && (
          <NameForm
            key={panelSetup.id}
            label={`New name for ${panelSetup.name}`}
            initial={panelSetup.name}
            onSubmit={(name) => {
              if (change(() => renameSimSetup(panelSetup.id, name))) closePanel();
            }}
            onCancel={closePanel}
          />
        )}
        {panel?.kind === 'export' && panelSetup && (
          <ExportSetupPanel
            key={panelSetup.id}
            setup={panelSetup}
            simcInput={simcInput}
            onClose={closePanel}
          />
        )}
        {panel?.kind === 'import' ? (
          <ImportSetupPanel
            onImport={(name, values) =>
              change(() => addSimSetup(name, values, { activate: false }))
            }
            onClose={closePanel}
          />
        ) : (
          <button type="button" onClick={() => openPanel({ kind: 'import' })} className="btn-sm">
            Import a setup
          </button>
        )}
      </div>

      <ConfirmModal
        isOpen={deleteId !== null}
        onClose={closeDelete}
        onConfirm={() => {
          if (deleteId && change(() => deleteSimSetup(deleteId))) {
            // The Delete button is gone by the time the dialog gives the focus back.
            window.setTimeout(() => manageRef.current?.focus(), 0);
          }
        }}
        title="Delete sim setup"
        message={`Delete ${setups.find((setup) => setup.id === deleteId)?.name ?? 'this setup'}? Your current settings stay as they are. This can't be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
      />
      <ConfirmModal
        isOpen={confirmSave}
        onClose={closeConfirmSave}
        onConfirm={overwriteActive}
        title="Save with less?"
        message={`${activeSetup?.name ?? 'This setup'} has settings that are empty now: ${emptied.join(', ')}. Saving removes them from the setup. To get them back instead, cancel and apply the setup again.`}
        confirmLabel="Save anyway"
        cancelLabel="Cancel"
        variant="danger"
      />
    </section>
  );
}

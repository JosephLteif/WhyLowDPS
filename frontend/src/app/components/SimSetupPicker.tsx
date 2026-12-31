'use client';

import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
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
import { useDismissOnOutside } from '../lib/useDismissOnOutside';
import ConfirmModal from './ConfirmModal';
import { useSimContext } from './SimContext';
import { ExportSetupPanel, ImportSetupPanel } from './SimSetupTransfer';

const MULTI_SELECT_KEY = 'whylowdps_multi_consumables_enabled';
const MENU_ITEM =
  'focus-visible:ring-gold/60 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset';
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
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const closeMenu = () => {
    // The clicked item goes away with the menu, so keep the keyboard position.
    if (menuRef.current?.contains(document.activeElement)) menuButtonRef.current?.focus();
    setMenuOpen(false);
  };
  useDismissOnOutside(menuRef, menuOpen, closeMenu);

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
    if (panel) (panel.kind === 'new' ? menuButtonRef : doneRef).current?.focus();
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
    <section aria-label="Sim setups" className="px-4 py-2.5 [&>*+*:not(:empty)]:mt-3">
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="sr-only">Saved setups</h2>
        <div ref={menuRef} className="relative -ml-2 max-w-full min-w-0">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={activeSetup ? `Saved setups: ${activeSetup.name}` : undefined}
            className="focus-visible:ring-gold/60 flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/5 focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="truncate">{activeSetup?.name ?? 'Saved setups'}</span>
            <ChevronDown
              aria-hidden
              strokeWidth={2}
              className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform motion-reduce:transition-none ${menuOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <div
            id={menuId}
            hidden={!menuOpen}
            className="border-border bg-surface-2 absolute top-full left-0 z-40 mt-1 w-[min(16rem,calc(100vw-3rem))] rounded-xl border p-1.5 shadow-xl"
          >
            {setups.length > 0 && (
              <div
                role="group"
                aria-label="Apply a setup"
                className="border-border mb-1.5 max-h-64 overflow-y-auto border-b pb-1.5"
              >
                {setups.map((setup) => (
                  <button
                    key={setup.id}
                    type="button"
                    aria-pressed={setup.id === activeId}
                    onClick={() => {
                      closeMenu();
                      setWaitingId(setup.id);
                    }}
                    className={`${MENU_ITEM} ${setup.id === activeId ? 'text-gold' : 'text-zinc-200'}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{setup.name}</span>
                    {setup.id === activeId && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openPanel({ kind: 'new' });
              }}
              className={`${MENU_ITEM} text-zinc-200`}
            >
              Save as new
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                setManaging(true);
              }}
              className={`${MENU_ITEM} text-zinc-200`}
            >
              Manage setups
            </button>
          </div>
        </div>
        {setups.length === 0 && (
          <p className="text-sm text-zinc-300">
            Save your fight, buffs and consumables to use them again later.
          </p>
        )}
        {edited && (
          <>
            <span className="text-gold text-xs font-medium">Edited</span>
            <button
              type="button"
              onClick={() => (emptied.length > 0 ? setConfirmSave(true) : overwriteActive())}
              className="btn-sm ml-auto"
            >
              Save
            </button>
          </>
        )}
      </div>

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

      <div hidden={!managing} className="border-border/70 space-y-3 border-t pt-3">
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
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => openPanel({ kind: 'import' })} className="btn-sm">
              Import a setup
            </button>
            <button
              ref={doneRef}
              type="button"
              aria-label="Done managing setups"
              onClick={() => {
                if (panel?.kind !== 'new') closePanel();
                setManaging(false);
                menuButtonRef.current?.focus();
              }}
              className="btn-sm"
            >
              Done
            </button>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={deleteId !== null}
        onClose={closeDelete}
        onConfirm={() => {
          if (deleteId && change(() => deleteSimSetup(deleteId))) {
            // The Delete button is gone by the time the dialog gives the focus back.
            window.setTimeout(() => doneRef.current?.focus(), 0);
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

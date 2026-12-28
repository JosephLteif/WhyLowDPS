import { isRecord, SETUP_FIELDS, setupSimcText, type SetupValues } from './sim-setups';
import { createUuid } from './uuid';

// Keys that start with `whylowdps_` are swapped per user by switchBrowserUserScope.
export const SIM_SETUPS_STORAGE_KEY = 'whylowdps_sim_setups';
const BROKEN_COPY_KEY = 'whylowdps_sim_setups_unreadable';
const FORMAT_VERSION = 1;
export const MAX_SETUPS = 50;
export const MAX_SETUP_NAME_LENGTH = 60;
export const MAX_IMPORT_LENGTH = 1_000_000;
const EXPORT_TYPE = 'whylowdps-sim-setup';

export interface SimSetup {
  id: string;
  name: string;
  /** As saved. Not checked against the current season, see resolveSetup. */
  values: SetupValues;
}

export interface SimSetupList {
  setups: SimSetup[];
  activeId: string | null;
}

/** The stored object as is, so data from a newer version or a broken entry survives a save. */
type RawStore = Record<string, unknown> & { setups: unknown[] };

function parseSetup(raw: unknown): SimSetup | null {
  if (!isRecord(raw) || !isRecord(raw.values)) return null;
  if (typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string') return null;
  return { id: raw.id, name: cleanSetupName(raw.name) || 'Unnamed setup', values: raw.values };
}

function readRaw(): { store: RawStore; broken: string | null } {
  const empty: RawStore = { version: FORMAT_VERSION, activeId: null, setups: [] };
  let text: string | null = null;
  try {
    text = localStorage.getItem(SIM_SETUPS_STORAGE_KEY);
    if (!text) return { store: empty, broken: null };
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed) && Array.isArray(parsed.setups)) {
      return { store: { ...parsed, setups: parsed.setups }, broken: null };
    }
  } catch {}
  return { store: empty, broken: text };
}

function toList(store: RawStore): SimSetupList {
  const seen = new Set<string>();
  const setups: SimSetup[] = [];
  for (const raw of store.setups) {
    const setup = parseSetup(raw);
    if (!setup || seen.has(setup.id)) continue;
    seen.add(setup.id);
    setups.push(setup);
  }
  const activeId =
    typeof store.activeId === 'string' && seen.has(store.activeId) ? store.activeId : null;
  return { setups, activeId };
}

export function loadSimSetups(): SimSetupList {
  return toList(readRaw().store);
}

/** Reads the latest data first, so another tab's change is not lost. Throws if it cannot save. */
function update(change: (store: RawStore) => RawStore): SimSetupList {
  const { store, broken } = readRaw();
  if (broken) localStorage.setItem(BROKEN_COPY_KEY, broken);
  const next = change(store);
  localStorage.setItem(SIM_SETUPS_STORAGE_KEY, JSON.stringify(next));
  return toList(next);
}

function changeEntry(
  store: RawStore,
  id: string,
  change: (entry: Record<string, unknown>) => Record<string, unknown>
): RawStore {
  let found = false;
  const setups = store.setups.map((entry) => {
    if (found || !isRecord(entry) || entry.id !== id || !parseSetup(entry)) return entry;
    found = true;
    return change(entry);
  });
  if (!found) throw new Error('This setup was deleted in another window.');
  return { ...store, setups };
}

export function cleanSetupName(name: string): string {
  return (
    name
      // Control characters and marks that change the reading direction.
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_SETUP_NAME_LENGTH)
      .trim()
  );
}

function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((value) => value.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let index = 2; ; index += 1) {
    const suffix = ` (${index})`;
    const candidate = `${name.slice(0, MAX_SETUP_NAME_LENGTH - suffix.length).trim()}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function addSimSetup(
  name: string,
  values: SetupValues,
  { activate }: { activate: boolean }
): SimSetupList {
  return update((store) => {
    const { setups } = toList(store);
    if (setups.length >= MAX_SETUPS) {
      throw new Error(`You can keep up to ${MAX_SETUPS} setups. Delete one first.`);
    }
    const id = createUuid();
    const entry = {
      id,
      name: uniqueName(
        cleanSetupName(name) || 'Unnamed setup',
        setups.map((setup) => setup.name)
      ),
      values,
    };
    return {
      ...store,
      setups: [...store.setups, entry],
      ...(activate ? { activeId: id } : {}),
    };
  });
}

/** Saves the current settings over a setup. Settings this version does not know are kept. */
export function overwriteSimSetup(id: string, values: SetupValues): SimSetupList {
  return update((store) =>
    changeEntry(store, id, (entry) => ({
      ...entry,
      values: { ...(entry.values as SetupValues), ...values },
    }))
  );
}

export function renameSimSetup(id: string, name: string): SimSetupList {
  return update((store) => {
    const others = toList(store).setups.filter((setup) => setup.id !== id);
    const next = uniqueName(
      cleanSetupName(name) || 'Unnamed setup',
      others.map((setup) => setup.name)
    );
    return changeEntry(store, id, (entry) => ({ ...entry, name: next }));
  });
}

export function deleteSimSetup(id: string): SimSetupList {
  return update((store) => ({
    ...store,
    activeId: store.activeId === id ? null : store.activeId,
    setups: store.setups.filter((entry) => !isRecord(entry) || entry.id !== id),
  }));
}

export function setActiveSimSetup(id: string | null): SimSetupList {
  return update((store) => ({ ...store, activeId: id }));
}

export function exportSimSetup(setup: SimSetup): string {
  return JSON.stringify(
    { type: EXPORT_TYPE, version: FORMAT_VERSION, name: setup.name, values: setup.values },
    null,
    2
  );
}

export interface ImportedSetup {
  name: string;
  values: SetupValues;
  simcText: { key: string; label: string; text: string }[];
  /** How many settings were left out because they could not be read. */
  skipped: number;
}

/** A setting from a newer version. Only simple values are kept, never anything SimC could run. */
function isSafeUnknown(key: string, value: unknown): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) return false;
  if (typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{0,64}$/.test(value);
}

/** Reads text from another person. Throws an error with a message for the user. */
export function parseSimSetupImport(text: string): ImportedSetup {
  if (text.length > MAX_IMPORT_LENGTH) throw new Error('This is too long to be a sim setup.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This is not a sim setup. Copy the whole text and try again.');
  }
  if (!isRecord(parsed) || parsed.type !== EXPORT_TYPE || !isRecord(parsed.values)) {
    throw new Error('This is not a sim setup. Copy the whole text and try again.');
  }

  const values: SetupValues = {};
  let skipped = 0;
  const fields = new Map(SETUP_FIELDS.map((field) => [field.key, field]));
  let unknownCount = 0;
  for (const [key, raw] of Object.entries(parsed.values)) {
    const field = fields.get(key);
    const value = field ? field.validate(raw) : raw;
    if (field ? value !== undefined : isSafeUnknown(key, raw) && (unknownCount += 1) <= 50) {
      values[key] = value;
    } else {
      skipped += 1;
    }
  }
  return {
    name: (typeof parsed.name === 'string' && cleanSetupName(parsed.name)) || 'Imported setup',
    values,
    simcText: setupSimcText(values),
    skipped,
  };
}

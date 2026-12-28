import { useSyncExternalStore } from 'react';

/**
 * `pages` lists the most used pages directly, `sections` keeps every page inside its section, and
 * `rail` is a thin bar that opens pages beside it.
 */
export type SidebarLayout = 'pages' | 'sections' | 'rail';

const SECTIONS_ORDER = [
  'Dashboard',
  'Sim',
  'Upgrades',
  'Analysis',
  'Dungeons & Routes',
  'History',
  'Queue',
  'My Characters',
];

const LAYOUT_KEY = 'whylowdps_sidebar_layout';
const ORDER_KEY = 'whylowdps_sidebar_order';
const HIDDEN_KEY = 'whylowdps_sidebar_hidden';
const LEGACY_VISIBLE_KEY = 'whylowdps_sidebar_visible';
/** Sent when the user picks a layout, also when it is the one already in use. */
export const SIDEBAR_LAYOUT_EVENT = 'whylowdps:sidebar-layout';

export const SIDEBAR_DEFAULT_ORDER: Record<SidebarLayout, string[]> = {
  pages: [
    'Dashboard',
    'History',
    'Queue',
    'Sim',
    'Upgrades',
    'My Characters',
    'Analysis',
    'Dungeons & Routes',
  ],
  sections: SECTIONS_ORDER,
  rail: SECTIONS_ORDER,
};

function readLabels(key: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!Array.isArray(parsed)) return null;
    const known = new Set(SECTIONS_ORDER);
    return [...new Set(parsed)].filter((v): v is string => typeof v === 'string' && known.has(v));
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // The sidebar still works when storage is unavailable.
  }
}

/** Returns the order the user chose, or null when they never changed it. */
export function loadSidebarOrder(): string[] | null {
  const saved = readLabels(ORDER_KEY);
  if (!saved || saved.length === 0) return null;
  // Older versions saved the default order on every visit, so it is not a choice.
  const oldDefault = SECTIONS_ORDER.filter((label) => saved.includes(label));
  return saved.every((label, index) => label === oldDefault[index]) ? null : saved;
}

export function saveSidebarOrder(order: string[] | null) {
  write(ORDER_KEY, order && JSON.stringify(order));
}

export function loadHiddenSections(): string[] {
  const hidden = readLabels(HIDDEN_KEY);
  if (hidden) return hidden;
  const visible = readLabels(LEGACY_VISIBLE_KEY);
  if (!visible || visible.length === 0) return [];
  // Older versions dropped My Characters from the list while signed out, so its absence says nothing.
  return SECTIONS_ORDER.filter((label) => label !== 'My Characters' && !visible.includes(label));
}

export function saveHiddenSections(hidden: string[]) {
  write(HIDDEN_KEY, JSON.stringify(hidden));
}

export function orderSidebarLabels(
  labels: string[],
  layout: SidebarLayout,
  customOrder: string[] | null
): string[] {
  const wanted = [...(customOrder ?? []), ...SIDEBAR_DEFAULT_ORDER[layout]];
  return [...new Set(wanted)].filter((label) => labels.includes(label));
}

export function getSidebarLayout(): SidebarLayout {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    return saved === 'sections' || saved === 'rail' ? saved : 'pages';
  } catch {
    return 'pages';
  }
}

export function setSidebarLayout(layout: SidebarLayout) {
  write(LAYOUT_KEY, layout);
  window.dispatchEvent(new Event(SIDEBAR_LAYOUT_EVENT));
}

function subscribeToLayout(listener: () => void) {
  window.addEventListener(SIDEBAR_LAYOUT_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(SIDEBAR_LAYOUT_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useSidebarLayout(): SidebarLayout {
  return useSyncExternalStore(subscribeToLayout, getSidebarLayout, () => 'pages');
}

'use client';

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

/** Bars this close to the bottom edge, or to the bar below them, push the notifications up. */
const NEAR_BOTTOM = 96;

const bars = new Set<Element>();
const barListeners = new Set<() => void>();

/** Pass as `ref` to anything at the bottom of the window that notifications must not cover. */
export function registerBottomBar(element: Element | null) {
  if (!element) return;
  bars.add(element);
  barListeners.forEach((listener) => listener());
  return () => {
    bars.delete(element);
    barListeners.forEach((listener) => listener());
  };
}

/** How much of the bottom edge is taken by bars that share the dock's columns. */
function coveredHeight(dock: Element): number {
  const { left, right } = dock.getBoundingClientRect();
  const rows = [...bars]
    .map((bar) => bar.getBoundingClientRect())
    .filter((bar) => bar.height > 0 && bar.right > left && bar.left < right)
    .filter((bar) => bar.top < window.innerHeight)
    .map((bar) => ({
      gap: window.innerHeight - bar.bottom,
      height: window.innerHeight - bar.top,
    }))
    .sort((a, b) => a.gap - b.gap);
  let covered = 0;
  for (const row of rows) {
    if (row.gap <= covered + NEAR_BOTTOM) covered = Math.max(covered, row.height);
  }
  return Math.round(covered);
}

function subscribeToBars(listener: () => void) {
  barListeners.add(listener);
  return () => {
    barListeners.delete(listener);
  };
}

function useCoveredHeight(dock: Element | null): number {
  const [covered, setCovered] = useState(0);

  useEffect(() => {
    if (!dock) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCovered(coveredHeight(dock)));
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    const watch = () => {
      observer?.disconnect();
      observer?.observe(document.body);
      bars.forEach((bar) => observer?.observe(bar));
      measure();
    };
    watch();
    const unsubscribe = subscribeToBars(watch);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      unsubscribe();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, { capture: true });
    };
  }, [dock]);

  return covered;
}

const DockContext = createContext<{ element: HTMLElement | null } | null>(null);

/** The one place for notifications: they stack in the corner, above any bar that is there. */
export function NotificationDockProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const covered = useCoveredHeight(element);
  const context = useMemo(() => ({ element }), [element]);

  return (
    <DockContext.Provider value={context}>
      {children}
      {/* Cards that matter before login go above SplashScreen (z-[9999]). */}
      <div
        ref={setElement}
        className="pointer-events-none fixed right-4 z-[140] flex w-[calc(100%-2rem)] max-w-[380px] flex-col gap-3 transition-[bottom] duration-200 has-[[data-above-login]>*]:z-[10000] motion-reduce:transition-none sm:right-6"
        style={{ bottom: `calc(max(1rem, env(safe-area-inset-bottom, 0px)) + ${covered}px)` }}
      />
    </DockContext.Provider>
  );
}

const ORDER = { toast: 1, prompt: 2, activity: 3 };

/** Puts its children in the dock. Short messages go on top, ongoing work at the bottom. */
export function NotificationDockItem({
  kind = 'toast',
  aboveLogin = false,
  live = false,
  children,
}: {
  kind?: keyof typeof ORDER;
  aboveLogin?: boolean;
  live?: boolean;
  children: ReactNode;
}) {
  const dock = useContext(DockContext);
  const item = (
    <div
      className="flex flex-col items-end gap-3 empty:hidden"
      style={{ order: ORDER[kind] }}
      data-above-login={aboveLogin || undefined}
      aria-live={live ? 'polite' : undefined}
      aria-atomic={live ? false : undefined}
    >
      {children}
    </div>
  );
  // Without a dock, as in a component test, the card shows in place.
  if (!dock) return item;
  return dock.element ? createPortal(item, dock.element) : null;
}

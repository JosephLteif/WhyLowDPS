import { useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();

/** Shares the number of unfinished sims, so only one component has to poll the queue. */
export function setQueueCount(next: number) {
  if (next === count) return;
  count = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useQueueCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => count,
    () => 0
  );
}

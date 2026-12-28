'use client';

import { useEffect, useState } from 'react';
import { getGameContext, type GameContext } from './api';
import type { ItemBoost } from './itemBoosts';

let cachedContext: GameContext | null = null;
let contextPromise: Promise<void> | null = null;
let listening = false;
const subscribers = new Set<(context: GameContext) => void>();

/** Failed requests are not cached, so the next mount tries again. */
function loadContext(): Promise<void> {
  if (contextPromise) return contextPromise;
  const request: Promise<void> = getGameContext()
    .then((context) => {
      if (contextPromise !== request) return; // replaced by a newer request
      cachedContext = context;
      subscribers.forEach((notify) => notify(context));
    })
    .catch(() => {
      if (contextPromise === request) contextPromise = null;
    });
  contextPromise = request;
  return request;
}

/** New game data can bring a new season, so read the rules again after a sync. */
function onCacheStatus(event: Event) {
  if ((event as CustomEvent<{ status?: string }>).detail?.status !== 'ready') return;
  contextPromise = null;
  void loadContext();
}

export function useGameContext(): GameContext | null {
  const [context, setContext] = useState<GameContext | null>(cachedContext);

  useEffect(() => {
    if (!listening) {
      listening = true;
      window.addEventListener('whylowdps-cache-refresh-status', onCacheStatus);
    }
    subscribers.add(setContext);
    if (cachedContext) setContext(cachedContext);
    void loadContext();
    return () => {
      subscribers.delete(setContext);
    };
  }, []);

  return context;
}

const NO_BOOSTS: ItemBoost[] = [];

export function useItemBoosts(): ItemBoost[] {
  return useGameContext()?.rules?.item_boosts ?? NO_BOOSTS;
}

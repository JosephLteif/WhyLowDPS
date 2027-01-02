import { useEffect, useState } from 'react';
import { API_URL } from './api';

export interface PreviewTrinket {
  item_id: number;
  name: string;
  ilevel: number;
}

/** What the sim will really run, counted by the same code that builds it. */
export interface TrinketMatrixPreview {
  trinket_count: number;
  combo_count: number;
  max_paired: number;
  /** Too many trinkets for every pair, so each one is simmed once first. */
  needs_quick_test: boolean;
  /** Simmed below the target, because they cannot be upgraded that far. */
  below_target: PreviewTrinket[];
  /** Not simmed, because they only exist above the target. */
  above_target: PreviewTrinket[];
}

const COUNT_FAILED = 'Could not count the trinkets. You can still run the sim.';

const DEBOUNCE_MS = 250;

/** `payload` is the sim request, or null while there is nothing to count. */
export function useTrinketMatrixPreview(payload: Record<string, unknown> | null) {
  const body = payload ? JSON.stringify(payload) : null;
  const [answer, setAnswer] = useState<{
    body: string;
    preview: TrinketMatrixPreview | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/api/trinket-matrix/preview`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (res.ok && data) setAnswer({ body, preview: data, error: null });
        else setAnswer({ body, preview: null, error: data?.detail || COUNT_FAILED });
      } catch {
        if (!controller.signal.aborted) setAnswer({ body, preview: null, error: COUNT_FAILED });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [body]);

  const isCurrent = body !== null && answer?.body === body;
  return {
    preview: isCurrent ? answer.preview : null,
    error: isCurrent ? answer.error : null,
    loading: body !== null && !isCurrent,
  };
}

import { useEffect, useState } from 'react';
import { API_URL, fetchJson } from './api';

export type ModalSpeed = 'standard' | 'fast';

/** The lowest and highest value to expect, for about four out of five sims. */
type Range = [low: number, high: number];

export interface Forecast {
  seconds: number;
  seconds_range: Range;
  usd: number;
  usd_range: Range;
}

export interface ModalForecast extends Forecast {
  /** Whether the sim can start within this month's limit. */
  fits: boolean;
}

/** The SimC version on Modal, compared with the one on this PC. */
export interface ModalSimc {
  state: 'ready' | 'updating' | 'limit' | 'failed';
  /** The commit on this PC. */
  pc: string | null;
  /** Whether sims can run there at all, maybe with another version. */
  usable: boolean;
  error: string | null;
}

export const SIMC_CHECK_MS = 15_000;

export interface SimEstimate {
  /** False on other devices, where Modal cannot be used. */
  this_pc: boolean;
  pc: { seconds: number; seconds_range: Range };
  /** What Modal at Standard speed would take. Only until the user connects an account. */
  offer: Forecast | null;
  /** Null until the user connects an account. */
  modal:
    | (Record<ModalSpeed, ModalForecast> & {
        /** The PC and Modal together. Needs the same SimC version on both. */
        both: Record<ModalSpeed, ModalForecast>;
        simc: ModalSimc;
        spent_usd: number;
        monthly_cap_usd: number;
      })
    | null;
}

export interface EstimateRequest {
  setups: number;
  quick_tests?: number;
  /** The settings of each sim that one press of the button starts. */
  runs: Record<string, unknown>[];
  /** The lines with the class and spec. */
  character: string;
}

/** Only what the estimate needs, because a whole export is long. */
export function classAndSpecLines(simcInput: string): string {
  return (simcInput.match(/^\s*(?:[a-z_]+="[^"\n]*"|spec=\w+)/gim) ?? []).slice(0, 2).join('\n');
}

/** What the next sim would take. Null while unknown, and the button works without it. Asks again when
 * `account` changes, which stands for the Modal account. */
export function useSimEstimate(request: EstimateRequest | null, account = ''): SimEstimate | null {
  const [estimate, setEstimate] = useState<SimEstimate | null>(null);
  const body = request && request.setups > 0 ? JSON.stringify(request) : null;
  const updating = estimate?.modal?.simc.state === 'updating';
  const [check, setCheck] = useState(0);
  useEffect(() => {
    if (!updating) return;
    const timer = setInterval(() => setCheck((count) => count + 1), SIMC_CHECK_MS);
    return () => clearInterval(timer);
  }, [updating]);
  useEffect(() => {
    if (!body) return;
    let current = true;
    // Selecting items one by one should not ask for each of them.
    const timer = setTimeout(() => {
      fetchJson<SimEstimate>(`${API_URL}/api/modal/estimate`, { method: 'POST', body })
        .then((next) => {
          if (current) setEstimate(next);
        })
        .catch(() => {
          if (current) setEstimate(null);
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [body, check, account]);
  return estimate;
}

export function formatSimTime(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
}

export function formatTimeRange([low, high]: Range): string {
  const [from, to] = [low, high].map(formatSimTime);
  if (from === to) return to;
  // "2–4 min", but "50 min–1 h 10 min".
  return high < 3570 ? `${from.replace(' min', '')}–${to}` : `${from}–${to}`;
}

/** Whether the range is too wide to help. One finished sim of the same kind is enough to narrow it. */
export function isRough([low, high]: Range): boolean {
  return high > low * 3;
}

export function formatUsdRange([low, high]: Range): string {
  const [from, to] = [low, high].map(formatUsd);
  if (from === to) return to;
  return low < 0.01 ? `up to ${to}` : `${from}–${to.slice(1)}`;
}

export function formatUsd(usd: number): string {
  return usd > 0 && usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`;
}

/** The limit counts calendar months in UTC. */
export function limitResetDate(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleDateString(
    'en-US',
    { month: 'long', day: 'numeric', timeZone: 'UTC' }
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AUGMENT_RUNE_OPTIONS,
  FLASK_OPTIONS,
  FOOD_OPTIONS,
  OptionEntry,
  POTION_OPTIONS,
  TEMP_ENCHANT_OPTIONS,
} from './sim-options-catalog';
import { API_URL } from './api';

type ConsumableOptionsResponse = {
  flasks?: OptionEntry[];
  foods?: OptionEntry[];
  potions?: OptionEntry[];
  augments?: OptionEntry[];
  temp_enchants?: OptionEntry[];
  resolved_expansion?: number | null;
};

function dedupeOptions(options: OptionEntry[]): OptionEntry[] {
  const seen = new Set<string>();
  const out: OptionEntry[] = [];
  for (const opt of options) {
    const key = `${opt.token || ''}::${opt.key || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(opt);
  }
  return out;
}

function inferQuality(opt: OptionEntry): number | undefined {
  if (opt.craftingQuality && opt.craftingQuality >= 1 && opt.craftingQuality <= 3) return opt.craftingQuality;
  const token = String(opt.token || opt.key || '').toLowerCase();
  const tokenMatch = token.match(/_([1-3])$/);
  if (tokenMatch) return Number(tokenMatch[1]);
  const label = String(opt.label || '');
  if (/\(gold\)/i.test(label) || /\btier\s*3\b/i.test(label)) return 3;
  if (/\(silver\)/i.test(label) || /\btier\s*2\b/i.test(label)) return 2;
  if (/\(bronze\)/i.test(label) || /\btier\s*1\b/i.test(label)) return 1;
  return undefined;
}

function normalizeQuality(options: OptionEntry[]): OptionEntry[] {
  return options.map((opt) => ({ ...opt, craftingQuality: inferQuality(opt) }));
}

/** The built-in lists also name older items for past results. Only offer the newest expansion. */
function currentFallback(options: OptionEntry[]): OptionEntry[] {
  const newest = Math.max(...options.map((opt) => opt.expansion ?? 0));
  return normalizeQuality(options.filter((opt) => opt.expansion === newest));
}

/** `ready` means the lists come from the server. Otherwise they may be out of date. */
export type ConsumableOptionsStatus = 'loading' | 'ready' | 'unavailable';

export function useConsumableOptions(expansion?: number) {
  const filterByExpansion = useCallback((options: OptionEntry[]): OptionEntry[] => {
    if (typeof expansion !== 'number' || !Number.isFinite(expansion) || expansion <= 0) return options;
    return options.filter((opt) => {
      const optionExpansion = opt.expansion;
      if (typeof optionExpansion !== 'number' || !Number.isFinite(optionExpansion)) return false;
      return optionExpansion === expansion;
    });
  }, [expansion]);

  const [flasks, setFlasks] = useState<OptionEntry[]>(filterByExpansion(currentFallback(FLASK_OPTIONS)));
  const [foods, setFoods] = useState<OptionEntry[]>(filterByExpansion(currentFallback(FOOD_OPTIONS)));
  const [potions, setPotions] = useState<OptionEntry[]>(filterByExpansion(currentFallback(POTION_OPTIONS)));
  const [augments, setAugments] = useState<OptionEntry[]>(
    filterByExpansion(currentFallback(AUGMENT_RUNE_OPTIONS))
  );
  const [tempEnchants, setTempEnchants] = useState<OptionEntry[]>(
    filterByExpansion(currentFallback(TEMP_ENCHANT_OPTIONS))
  );

  const [status, setStatus] = useState<ConsumableOptionsStatus>('loading');

  useEffect(() => {
    let canceled = false;
    const query =
      Number.isFinite(expansion) && (expansion || 0) > 0
        ? `?expansion=${encodeURIComponent(String(expansion))}`
        : '';
    fetch(`${API_URL}/api/gear/consumable-options${query}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: ConsumableOptionsResponse) => {
        if (canceled) return;
        if (Array.isArray(data.flasks)) {
          setFlasks(filterByExpansion(dedupeOptions(normalizeQuality(data.flasks))));
        }
        if (Array.isArray(data.foods)) {
          setFoods(filterByExpansion(dedupeOptions(normalizeQuality(data.foods))));
        }
        if (Array.isArray(data.potions)) {
          setPotions(filterByExpansion(dedupeOptions(normalizeQuality(data.potions))));
        }
        if (Array.isArray(data.augments)) {
          setAugments(filterByExpansion(dedupeOptions(normalizeQuality(data.augments))));
        }
        if (Array.isArray(data.temp_enchants)) {
          setTempEnchants(filterByExpansion(dedupeOptions(normalizeQuality(data.temp_enchants))));
        }
        const complete = [
          data.flasks,
          data.foods,
          data.potions,
          data.augments,
          data.temp_enchants,
        ].every(Array.isArray);
        setStatus(complete ? 'ready' : 'unavailable');
      })
      .catch(() => {
        // Keep static fallback options if the endpoint is unavailable.
        if (!canceled) setStatus('unavailable');
      });
    return () => {
      canceled = true;
    };
  }, [expansion, filterByExpansion]);

  return { flasks, foods, potions, augments, tempEnchants, status };
}

import { useEffect, useMemo, useState } from 'react';
import { API_URL, fetchJson } from '../lib/api';
import type { MissiveOption } from '../components/add-item/useAddItemState';
import {
  detectCraftedStatPair,
  getSingleStatOptions,
  getStatPairOptions,
} from '../lib/crafted-items';
import {
  type DropSource,
  getCraftedLevels,
  getEmbellishmentOptions,
  pickSourceChoice,
  prepareSourceDrops,
} from './drop-sources';
import type { DropItem, UpgradeTracks } from './types';

/** Saved with the page, so every field may be missing or from an older season. */
export interface SourceSettings {
  choices?: Record<string, string>;
  craftedStats?: string;
  craftedSingleStat?: string;
  craftedLevel?: number;
  craftedEmbellishment?: number;
}

export function readSourceSettings(value: unknown): SourceSettings {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : undefined);
  const number = (key: string) => (Number.isFinite(raw[key]) ? (raw[key] as number) : undefined);
  const choices =
    raw.choices && typeof raw.choices === 'object'
      ? Object.fromEntries(
          Object.entries(raw.choices).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : undefined;
  return {
    choices,
    craftedStats: text('craftedStats'),
    craftedSingleStat: text('craftedSingleStat'),
    craftedLevel: number('craftedLevel'),
    craftedEmbellishment: number('craftedEmbellishment'),
  };
}

/** Applies the chosen reward rank or crafting options to the loot of a seasonal source. */
export function useSourceDrops(
  source: DropSource | undefined,
  rawDrops: Record<string, DropItem[]> | null,
  upgradeTracks: UpgradeTracks,
  simcInput: string
) {
  const [settings, setSettings] = useState<SourceSettings>({});
  const [missives, setMissives] = useState<MissiveOption[]>([]);
  const isCrafted = source?.kind === 'crafted';

  useEffect(() => {
    if (!isCrafted) return;
    let cancelled = false;
    fetchJson<unknown>(`${API_URL}/api/data/missives`)
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        setMissives(data.filter((entry) => typeof entry?.token === 'string'));
      })
      .catch(() => {
        // Without stat options, items that need them are left out and the page says so.
      });
    return () => {
      cancelled = true;
    };
  }, [isCrafted]);

  const pairOptions = useMemo(() => getStatPairOptions(missives), [missives]);
  const singleOptions = useMemo(() => getSingleStatOptions(missives), [missives]);
  const detectedPair = useMemo(
    () => detectCraftedStatPair(simcInput, pairOptions),
    [simcInput, pairOptions]
  );
  const pair =
    pairOptions.find((option) => option.token === settings.craftedStats) ??
    pairOptions.find((option) => option.token === detectedPair) ??
    null;
  const single =
    singleOptions.find((option) => option.token === settings.craftedSingleStat) ??
    singleOptions.find((option) => pair?.token.split('/').includes(option.token)) ??
    null;
  const craftedLevels = useMemo(
    () => (isCrafted ? getCraftedLevels(rawDrops) : []),
    [isCrafted, rawDrops]
  );
  const craftedLevel =
    craftedLevels.find((level) => level === settings.craftedLevel) ?? craftedLevels[0] ?? null;
  const embellishments = useMemo(
    () => (isCrafted ? getEmbellishmentOptions(rawDrops) : []),
    [isCrafted, rawDrops]
  );
  const embellishmentId =
    embellishments.find((option) => option.item_id === settings.craftedEmbellishment)?.item_id ??
    null;

  const choice = source ? pickSourceChoice(source, settings.choices?.[source.kind]) : null;
  const infoKey = choice?.key ?? source?.kind ?? '';
  const prepared = useMemo(
    () =>
      source
        ? prepareSourceDrops(rawDrops, source, infoKey, {
            choice,
            upgradeTracks,
            crafted: { pair, single, embellishmentId },
            craftedLevel,
          })
        : { drops: rawDrops, leftOut: null },
    [source, rawDrops, infoKey, choice, upgradeTracks, pair, single, embellishmentId, craftedLevel]
  );

  return {
    ...prepared,
    settings,
    setSettings,
    infoKey,
    crafted: {
      pairOptions,
      pair,
      singleOptions,
      single,
      levels: craftedLevels,
      level: craftedLevel,
      embellishments,
      embellishmentId,
    },
  };
}

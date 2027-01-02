import { calculateMeaningfulDifferenceThreshold, classifyDpsDifference } from './result-insights';
import { pluralize } from './result-summary';

export interface TrinketSimResult {
  name: string;
  dps: number;
  delta: number;
  /** Error of this result's average. Missing in older results. */
  dps_error?: number;
  items: Array<Record<string, unknown>>;
}

export interface Trinket {
  /** The same item at another item level is another trinket. */
  key: string;
  itemId: number;
  name: string;
  ilevel: number;
  bonusIds: number[];
  /** "Hero 6/6", or empty when unknown. */
  track: string;
  equipped: boolean;
  /** The item as the sim reported it. */
  raw: Record<string, unknown>;
}

export interface TrinketPair {
  key: string;
  trinkets: [Trinket, Trinket];
  dps: number;
  delta: number;
  /** Differences from the current gear below this can be chance. */
  margin: number | null;
  /** Error of this pair's own average. Missing in older results. */
  dpsError?: number;
  /** Both trinkets are the ones worn now, so any difference is chance. */
  isCurrent: boolean;
}

export interface TrinketPartner {
  trinket: Trinket;
  pair: TrinketPair;
}

export interface TrinketRow {
  trinket: Trinket;
  /** Position among all trinkets, which stays the same while filtering. */
  rank: number;
  /** Best first. Holds only the kept trinket when one slot is locked. */
  partners: TrinketPartner[];
}

export interface TrinketAnalysis {
  /** The trinkets worn now. */
  equipped: Trinket[];
  /** The trinket every pair keeps, when one slot is locked. */
  locked: Trinket | null;
  pairs: TrinketPair[];
  rows: TrinketRow[];
}

export type TrinketOutcome = 'upgrade' | 'even' | 'downgrade';

export interface TrinketVerdict {
  kind: 'upgrade' | 'close' | 'keep' | 'none';
  /** The best pair that changes at least one trinket. */
  best: TrinketPair | null;
  title: string;
  detail: string;
}

function isTrinketSlot(item: Record<string, unknown>): boolean {
  return item.slot === 'trinket1' || item.slot === 'trinket2';
}

function isWornItem(item: Record<string, unknown>): boolean {
  return item.origin === 'equipped' || item.is_kept === true;
}

function parseTrinket(item: Record<string, unknown>, equippedKeys: Set<string>): Trinket {
  const itemId = Number(item.item_id) || 0;
  const ilevel = Number(item.ilevel) || 0;
  const name = typeof item.name === 'string' && item.name ? item.name : 'Unknown trinket';
  const key = `${itemId || name}:${ilevel}`;
  return {
    key,
    itemId,
    name,
    ilevel,
    bonusIds: Array.isArray(item.bonus_ids)
      ? item.bonus_ids.filter((id): id is number => typeof id === 'number')
      : [],
    track: typeof item.upgrade === 'string' ? item.upgrade : '',
    equipped: isWornItem(item) || equippedKeys.has(key),
    raw: item,
  };
}

/** The worn trinkets have no season of their own here. Older results have no season at all. */
function isCurrentSeasonResult(result: TrinketSimResult): boolean {
  return result.items
    .filter(isTrinketSlot)
    .every((item) => item.origin === 'equipped' || item.current_season !== false);
}

export function isTrinketResult(result: TrinketSimResult): boolean {
  return (result.items || []).some((item) => item.heatmap_kind === 'trinket');
}

/** Lists every trinket once, at the DPS of its best pair, with all the trinkets it was paired with. */
export function analyzeTrinketResults(
  results: TrinketSimResult[],
  { dpsError, includeOldSeasons = false }: { dpsError?: number; includeOldSeasons?: boolean } = {}
): TrinketAnalysis {
  const current = results.find(
    (result) => !isTrinketResult(result) && (result.items || []).filter(isTrinketSlot).length === 2
  );
  const equipped = (current?.items || [])
    .filter(isTrinketSlot)
    .map((item) => parseTrinket({ ...item, is_kept: true }, new Set()))
    .sort((a, b) => String(a.raw.slot).localeCompare(String(b.raw.slot)));
  const equippedKeys = new Set(equipped.map((trinket) => trinket.key));

  const pairsByKey = new Map<string, TrinketPair>();
  for (const result of results) {
    if (!isTrinketResult(result)) continue;
    if (!includeOldSeasons && !isCurrentSeasonResult(result)) continue;
    const trinkets = result.items
      .filter(isTrinketSlot)
      .map((item) => parseTrinket(item, equippedKeys));
    if (trinkets.length !== 2) continue;
    const key = trinkets
      .map((trinket) => trinket.key)
      .sort()
      .join('|');
    // A pair can be listed once per sim stage.
    const known = pairsByKey.get(key);
    if (known && known.dps >= result.dps) continue;
    pairsByKey.set(key, {
      key,
      trinkets: [trinkets[0], trinkets[1]],
      dps: result.dps,
      delta: result.delta || 0,
      margin: calculateMeaningfulDifferenceThreshold(dpsError, result.dps_error),
      dpsError: result.dps_error,
      isCurrent: trinkets.every((trinket) => trinket.equipped),
    });
  }
  const pairs = [...pairsByKey.values()].sort((a, b) => b.delta - a.delta);

  const trinketsByKey = new Map<string, Trinket>();
  const partnersByKey = new Map<string, TrinketPartner[]>();
  for (const pair of pairs) {
    pair.trinkets.forEach((trinket, index) => {
      if (!trinketsByKey.has(trinket.key)) trinketsByKey.set(trinket.key, trinket);
      const partners = partnersByKey.get(trinket.key) || [];
      partners.push({ trinket: pair.trinkets[1 - index], pair });
      partnersByKey.set(trinket.key, partners);
    });
  }

  const locked =
    [...trinketsByKey.values()].find(
      (trinket) =>
        isWornItem(trinket.raw) && partnersByKey.get(trinket.key)?.length === pairs.length
    ) || null;

  const rows = [...trinketsByKey.values()]
    .filter((trinket) => trinket.key !== locked?.key)
    .map((trinket) => ({ trinket, partners: partnersByKey.get(trinket.key) || [] }))
    .sort((a, b) => b.partners[0].pair.delta - a.partners[0].pair.delta)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  return { equipped, locked, pairs, rows };
}

export function trinketOutcome(pair: TrinketPair): TrinketOutcome {
  if (pair.isCurrent || classifyDpsDifference(pair.delta, pair.margin) === 'within-noise') {
    return 'even';
  }
  if (pair.delta === 0) return 'even';
  return pair.delta > 0 ? 'upgrade' : 'downgrade';
}

/** Whether a worn trinket is part of a pair. */
export function pairKeeps(pair: TrinketPair, worn: Trinket, locked: Trinket | null): boolean {
  // The sim can report another item level for the locked trinket than for the worn one.
  if (locked && locked.itemId > 0 && locked.itemId === worn.itemId) return true;
  return pair.trinkets.some((trinket) => trinket.key === worn.key);
}

/** You wear this trinket at another item level, so its name alone does not say which one is meant. */
export function isOtherVersionOfWorn(trinket: Trinket, equipped: Trinket[]): boolean {
  return (
    !trinket.equipped &&
    trinket.itemId > 0 &&
    equipped.some((worn) => worn.itemId === trinket.itemId && worn.ilevel !== trinket.ilevel)
  );
}

/** Says whether to change trinkets, and to which. */
export function getTrinketVerdict(
  { pairs, locked }: Pick<TrinketAnalysis, 'pairs' | 'locked'>,
  dpsLabel = 'DPS'
): TrinketVerdict {
  const formatDps = (value: number) =>
    `${Math.round(Math.abs(value)).toLocaleString()} ${dpsLabel}`;
  const candidates = pairs.filter((pair) => !pair.isCurrent);
  // A pair from an early sim stage can lead by luck. A sure gain below it is the better answer.
  const best = candidates.find((pair) => trinketOutcome(pair) === 'upgrade') || candidates[0];
  const noun = locked ? 'trinket' : 'pair';
  if (!best) {
    return {
      kind: 'none',
      best: null,
      title: 'Nothing to compare',
      detail: 'This sim has no other trinkets than the ones you wear.',
    };
  }

  const outcome = trinketOutcome(best);
  if (best.delta <= 0) {
    return {
      kind: 'keep',
      best,
      title: 'Keep your trinkets',
      detail:
        outcome === 'even'
          ? `No ${noun} beats them. The closest is about equal, ${formatDps(best.delta)} behind.`
          : `No ${noun} beats them. The closest is ${formatDps(best.delta)} behind.`,
    };
  }
  if (outcome === 'even') {
    return {
      kind: 'close',
      best,
      title: 'Too close to call',
      detail: `The best ${noun} is only ${formatDps(best.delta)} ahead, which is inside the margin of error. Your current trinkets are about as good.`,
    };
  }

  const certainty =
    best.margin == null
      ? 'This sim did not report a margin of error, so treat small gains with care.'
      : 'This gain is larger than the margin of error.';
  const equals = candidates.filter((pair) => {
    if (pair === best || pair.delta <= 0) return false;
    const margin =
      calculateMeaningfulDifferenceThreshold(best.dpsError, pair.dpsError) ?? best.margin;
    return classifyDpsDifference(best.delta - pair.delta, margin) === 'within-noise';
  }).length;
  return {
    kind: 'upgrade',
    best,
    title: `Best ${noun}`,
    detail: equals
      ? `${certainty} ${pluralize(equals, `other ${noun} is`, `other ${noun}s are`)} about as good.`
      : certainty,
  };
}

/** "+1,234", or "−1,234" with a real minus sign. */
export function formatSignedNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toLocaleString()}`;
}

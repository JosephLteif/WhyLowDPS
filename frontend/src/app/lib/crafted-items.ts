import type { ExternalItem, MissiveOption } from '../components/add-item/useAddItemState';

/** Item stats that stay empty until the crafter picks them. */
const CHOSEN_STAT_IDS = [24, 25];
/** The ids SimulationCraft reads in `crafted_stats=`. These are game constants, not season data. */
const STAT_ID_BY_TOKEN: Record<string, number> = {
  crit: 32,
  haste: 36,
  versatility: 40,
  mastery: 49,
};

type CraftedItemFields = Partial<
  Pick<
    ExternalItem,
    | 'source_type'
    | 'crafted_base_bonus_ids'
    | 'missive_count'
    | 'embellishment_options'
    | 'stats'
    | 'crafted_levels'
  >
>;

function isActualCraftedItem(item: CraftedItemFields): boolean {
  const sourceType = String(item.source_type || '').toLowerCase();
  return (
    sourceType.includes('profession') ||
    (Array.isArray(item.crafted_base_bonus_ids) && item.crafted_base_bonus_ids.length > 0) ||
    Number(item.missive_count || 0) > 0 ||
    Array.isArray(item.embellishment_options)
  );
}

export function missivesForItem(
  item: CraftedItemFields,
  missives: MissiveOption[]
): MissiveOption[] {
  if (!isActualCraftedItem(item)) return [];

  const secondaryStatIds = new Set([24, 25, 32, 36, 40, 49]);
  const itemSecondaryStatCount =
    item.stats?.filter((stat) => secondaryStatIds.has(Number(stat.id))).length || 0;
  const explicitMissiveCount = Number(item.missive_count || 0);
  const expectedCount = explicitMissiveCount > 0 ? explicitMissiveCount : itemSecondaryStatCount;
  if (expectedCount <= 0) return [];

  if (expectedCount === 1) {
    const labels: Record<string, string> = {
      crit: 'Critical Strike',
      haste: 'Haste',
      mastery: 'Mastery',
      versatility: 'Versatility',
    };
    const byToken = new Map<string, MissiveOption>();
    for (const missive of missives) {
      const tokens = missive.token.split('/').filter(Boolean);
      for (const token of tokens) {
        if (!labels[token] || byToken.has(token)) continue;
        byToken.set(token, {
          token,
          label: labels[token],
          stat_count: 1,
        });
      }
    }
    const singles = Array.from(byToken.values()).sort((a, b) => a.label.localeCompare(b.label));
    if (singles.length > 0) return singles;
  }

  const matching = missives.filter((missive) => {
    const statCount = Number(missive.stat_count || missive.token.split('/').filter(Boolean).length);
    return statCount === expectedCount;
  });
  return matching.length > 0 ? matching : missives;
}

function statTokens(token: string): string[] {
  return token.split('/').filter((part) => part in STAT_ID_BY_TOKEN);
}

/** Missives that set two secondary stats, which is what most crafted gear needs. */
export function getStatPairOptions(missives: MissiveOption[]): MissiveOption[] {
  return missives.filter((missive) => statTokens(missive.token).length === 2);
}

/** Choices for the few crafted items that only have room for one secondary stat. */
export function getSingleStatOptions(missives: MissiveOption[]): MissiveOption[] {
  return missivesForItem({ missive_count: 1 }, missives).filter(
    (missive) => statTokens(missive.token).length === 1
  );
}

/** How many stats the crafter has to pick, or null when the data does not say. */
export function chosenStatCount(item: CraftedItemFields): number | null {
  if (!Array.isArray(item.stats)) return null;
  return item.stats.filter((stat) => CHOSEN_STAT_IDS.includes(Number(stat.id))).length;
}

/** The stat pair used most on the character's equipped crafted gear, if it is still offered. */
export function detectCraftedStatPair(simcInput: string, options: MissiveOption[]): string | null {
  const counts = new Map<string, number>();
  for (const line of simcInput.split('\n')) {
    const match = line.match(/^\s*[a-z_0-9]+=.*\bcrafted_stats=([\d/]+)/i);
    if (!match) continue;
    const ids = match[1].split('/').map(Number).sort();
    const option = options.find(
      (candidate) =>
        statTokens(candidate.token)
          .map((token) => STAT_ID_BY_TOKEN[token])
          .sort()
          .join('/') === ids.join('/')
    );
    if (option) counts.set(option.token, (counts.get(option.token) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export interface CraftedChoices {
  pair: MissiveOption | null;
  single: MissiveOption | null;
  /** Item id of the embellishment to add where an item allows it. */
  embellishmentId: number | null;
}

/**
 * Bonus ids and SimC text for a crafted item, or null when it still needs stats.
 * Without its stats an item sims far too low, so it must not be used.
 */
export function buildCraftedItem(
  item: CraftedItemFields & { item_id: number },
  choices: CraftedChoices
): { bonus_ids: number[]; simc_string: string } | null {
  const needed = chosenStatCount(item);
  if (needed == null || needed > 2) return null;
  const missive = needed === 2 ? choices.pair : needed === 1 ? choices.single : null;
  if (needed > 0 && !missive) return null;

  const embellishment = item.embellishment_options?.find(
    (option) => option.item_id === choices.embellishmentId
  );
  const bonusIds = [
    ...new Set([
      ...(item.crafted_base_bonus_ids ?? []),
      // A pair missive on a one-stat item would set the wrong stat.
      ...(needed === 2 ? (missive?.bonus_ids ?? []) : []),
      ...(embellishment?.bonus_ids ?? []),
    ]),
  ];
  const stats = missive ? statTokens(missive.token).map((token) => STAT_ID_BY_TOKEN[token]) : [];
  return {
    bonus_ids: bonusIds,
    simc_string: [
      `,id=${item.item_id}`,
      bonusIds.length > 0 ? `,bonus_id=${bonusIds.join('/')}` : '',
      stats.length > 0 ? `,crafted_stats=${stats.join('/')}` : '',
    ].join(''),
  };
}

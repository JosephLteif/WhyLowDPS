export type DropSourceKind =
  | 'raid'
  | 'dungeon'
  | 'world-boss'
  | 'delve'
  | 'prey'
  | 'bonus-roll'
  | 'crafted'
  | 'pvp'
  | 'vendor'
  | 'catalyst'
  | 'other';

/** Whether the game picks the item at random or the player chooses it. */
export type DropMode = 'random' | 'chosen' | 'unknown';

/**
 * Source types carry season suffixes ("delve-mid2") and differ per feed version, so they are
 * matched by the word in them. The first match wins: "pvp-world" is PvP, "raid-vendor" a vendor.
 */
const SOURCE_TYPES: [RegExp, DropSourceKind, DropMode][] = [
  [/bonus[\s_-]*roll/, 'bonus-roll', 'random'],
  [/catalyst/, 'catalyst', 'chosen'],
  [/craft|profession/, 'crafted', 'chosen'],
  [/pvp|honor|conquest/, 'pvp', 'chosen'],
  [/vendor/, 'vendor', 'chosen'],
  [/world[\s_-]*boss/, 'world-boss', 'random'],
  [/raid/, 'raid', 'random'],
  [/dungeon|mythic|mplus/, 'dungeon', 'random'],
  [/delve/, 'delve', 'random'],
  [/prey/, 'prey', 'random'],
];

const KIND_LABELS: Record<DropSourceKind, string> = {
  raid: 'Raid boss',
  dungeon: 'Dungeon',
  'world-boss': 'World boss',
  delve: 'Delve',
  prey: 'Prey',
  'bonus-roll': 'Bonus roll',
  crafted: 'Crafted',
  pvp: 'PvP',
  vendor: 'Vendor',
  catalyst: 'Catalyst',
  other: 'Other source',
};

function matchSourceType(sourceType: unknown) {
  const type = String(sourceType || '').toLowerCase();
  return SOURCE_TYPES.find(([pattern]) => pattern.test(type));
}

export function dropSourceKind(sourceType: unknown): DropSourceKind {
  return matchSourceType(sourceType)?.[1] ?? 'other';
}

/** An average gain or a chance only makes sense for sources that are "random". */
export function dropModeFor(sourceType: unknown): DropMode {
  return matchSourceType(sourceType)?.[2] ?? 'unknown';
}

/** Source types that are ids, such as "bonus-roll", as words. Any other text stays as it is. */
export function sourceTypeText(sourceType: string): string {
  const kind = dropSourceKind(sourceType);
  const isPlainText = kind === 'raid' || kind === 'dungeon' || kind === 'other';
  return isPlainText || /\s/.test(sourceType) ? sourceType : KIND_LABELS[kind];
}

export function dropSourceKindLabel(kind: DropSourceKind): string {
  return KIND_LABELS[kind];
}

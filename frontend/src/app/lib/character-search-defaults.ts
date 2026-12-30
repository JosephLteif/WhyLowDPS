export type RealmOption = { slug: string; name: string };
export type CharacterHome = { region: string; realm: string };
export type AccountCharacter = CharacterHome & { level?: number };

export const SEARCH_REGIONS = ['us', 'eu', 'kr', 'tw'];

function normalizeRegion(region: unknown): string {
  const value = String(region ?? '')
    .trim()
    .toLowerCase();
  return SEARCH_REGIONS.includes(value) ? value : '';
}

/** Realms arrive as slugs, display names or SimC names: "argent-dawn", "Argent Dawn", "argent_dawn". */
function realmKey(realm: unknown): string {
  return String(realm ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/**
 * Blizzard does not share an account's region, so it is taken from where the highest-level
 * characters are. Pass a region to find the home realm within that region only.
 */
export function accountHome(
  characters: AccountCharacter[],
  withinRegion?: string
): CharacterHome | null {
  const candidates = characters
    .map((character) => ({
      region: normalizeRegion(character?.region),
      realm: String(character?.realm ?? ''),
      level: Number(character?.level) || 0,
    }))
    .filter(({ region }) => region && (!withinRegion || region === withinRegion));
  if (candidates.length === 0) return null;

  const topLevel = Math.max(...candidates.map(({ level }) => level));
  const mains = candidates.filter(({ level }) => level === topLevel);
  const region = mostCommon(mains.map((main) => main.region));
  const realm = mostCommon(mains.filter((main) => main.region === region).map((m) => m.realm));
  return { region, realm };
}

/** The last played or active character wins over where most of the account's characters are. */
export function defaultSearchRegion(
  lastCharacter: CharacterHome | null,
  characters: AccountCharacter[]
): string {
  return normalizeRegion(lastCharacter?.region) || accountHome(characters)?.region || 'us';
}

export function defaultSearchRealm(
  region: string,
  realms: RealmOption[],
  lastCharacter: CharacterHome | null,
  characters: AccountCharacter[]
): string {
  const lastRealm = normalizeRegion(lastCharacter?.region) === region ? lastCharacter?.realm : '';
  for (const wanted of [lastRealm, accountHome(characters, region)?.realm]) {
    const key = realmKey(wanted);
    if (!key) continue;
    const match = realms.find(({ slug, name }) => realmKey(slug) === key || realmKey(name) === key);
    if (match) return match.slug;
  }
  return realms[0]?.slug ?? '';
}

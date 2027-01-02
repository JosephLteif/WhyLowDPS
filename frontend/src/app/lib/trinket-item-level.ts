const STORAGE_KEY = 'whylowdps_trinket_item_level';
/** What most players can get, so a good place to start. */
const FIRST_TRACK = 'champion';

interface TrackLevel {
  level: number;
  itemLevel: number;
}

export interface ItemLevelChoice {
  track: string;
  itemLevel: number;
}

interface StoredChoice {
  track: string;
  level: number;
}

function readStoredChoice(): StoredChoice | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return typeof stored?.track === 'string' && Number.isFinite(stored?.level) ? stored : null;
  } catch {
    return null;
  }
}

/** Keeps the track and its level. Item levels change every season, and "Champion 4/6" does not. */
export function rememberItemLevel(
  tracks: Record<string, TrackLevel[]>,
  { track, itemLevel }: ItemLevelChoice
): void {
  const row = tracks[track]?.find((entry) => entry.itemLevel === itemLevel);
  if (!row) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ track, level: row.level }));
  } catch {
    // The choice still counts for this visit.
  }
}

/** The last choice, or the top of the Champion track when there is none that still exists. */
export function startingItemLevel(tracks: Record<string, TrackLevel[]>): ItemLevelChoice | null {
  const find = (name: string) =>
    Object.keys(tracks).find(
      (track) => track.toLowerCase() === name.toLowerCase() && tracks[track].length > 0
    );
  const top = (track: string) => Math.max(...tracks[track].map((row) => row.itemLevel));

  const stored = readStoredChoice();
  const storedTrack = stored && find(stored.track);
  if (stored && storedTrack) {
    const row = tracks[storedTrack].find((entry) => entry.level === stored.level);
    return { track: storedTrack, itemLevel: row?.itemLevel ?? top(storedTrack) };
  }
  const first = find(FIRST_TRACK);
  return first ? { track: first, itemLevel: top(first) } : null;
}

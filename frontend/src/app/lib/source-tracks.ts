import type { SeasonConfigResponse, SourceTrackDef } from './types';

/** Reward choices for a loot source, limited to the tracks the synced data has. */
export function getSourceTracks(
  seasonConfig: SeasonConfigResponse | null,
  kind: string,
  upgradeTracks: Record<string, unknown[]>
): SourceTrackDef[] {
  const rows = seasonConfig?.source_tracks?.[kind];
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => !!row?.key && (upgradeTracks[row.track]?.length ?? 0) > 0);
}

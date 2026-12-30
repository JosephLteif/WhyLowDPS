import type { RaidDifficultyKey } from '../../lib/character-panel-utils';

export const RAID_DIFFICULTY_LABELS: Record<RaidDifficultyKey, string> = {
  lfr: 'Raid Finder',
  normal: 'Normal',
  heroic: 'Heroic',
  mythic: 'Mythic',
};

export const RAID_DIFFICULTY_TEXT: Record<RaidDifficultyKey, string> = {
  lfr: 'text-emerald-400',
  normal: 'text-sky-400',
  heroic: 'text-amber-400',
  mythic: 'text-purple-400',
};

export const RAID_DIFFICULTY_FILL: Record<RaidDifficultyKey, string> = {
  lfr: 'bg-emerald-400',
  normal: 'bg-sky-400',
  heroic: 'bg-amber-400',
  mythic: 'bg-purple-400',
};

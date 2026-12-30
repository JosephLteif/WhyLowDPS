import PanelSection, { DetailRow } from '../shared/PanelSection';
import { RAID_DIFFICULTY_LABELS } from '../shared/raid-difficulty';
import type {
  CharacterProfilePayload,
  CharacterProfessionsPayload,
} from '../../lib/character-domain-types';
import {
  getCharacterValueLabel,
  parseCharacterProfessions,
  type CharacterMythicPlusSummary,
  type RaidTopProgress,
} from '../../lib/character-panel-utils';

type CharacterOverviewCardProps = {
  profile: CharacterProfilePayload;
  professions: CharacterProfessionsPayload;
  mythicPlus: Pick<CharacterMythicPlusSummary, 'score' | 'bestLevel' | 'bestDungeonName'>;
  raidProgress: RaidTopProgress | null;
  vaultSlotsOpen: number;
  vaultSlotsTotal: number;
};

function numberOrNull(value: unknown): number | null {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function formatRaidTopProgress(progress: RaidTopProgress | null): string {
  if (!progress) return 'No kills yet';
  return `${progress.killed} of ${progress.total} ${RAID_DIFFICULTY_LABELS[progress.difficulty]}`;
}

function professionList(
  professions: CharacterProfessionsPayload,
  category: 'primaries' | 'secondaries'
): string {
  return parseCharacterProfessions(professions, category)
    .map(({ name, skillPoints, maxSkillPoints }) => {
      if (skillPoints === null) return name;
      return maxSkillPoints === null
        ? `${name} ${skillPoints}`
        : `${name} ${skillPoints}/${maxSkillPoints}`;
    })
    .join(', ');
}

/** The groups under Stats on the Profile tab. Details Blizzard does not send are left out. */
export default function CharacterOverviewCard({
  profile,
  professions,
  mythicPlus,
  raidProgress,
  vaultSlotsOpen,
  vaultSlotsTotal,
}: CharacterOverviewCardProps) {
  const equipped = numberOrNull(profile.equipped_item_level);
  const average = numberOrNull(profile.average_item_level);
  const details = [
    { label: 'Guild', value: getCharacterValueLabel(profile.guild) },
    {
      label: 'Average item level',
      value: average !== null && average !== equipped ? average.toLocaleString() : null,
    },
    {
      label: 'Achievement points',
      value: numberOrNull(profile.achievement_points)?.toLocaleString(),
    },
    { label: 'Professions', value: professionList(professions, 'primaries') },
    { label: 'Secondary professions', value: professionList(professions, 'secondaries') },
  ].filter((detail) => detail.value);

  return (
    <>
      <PanelSection title="This season">
        <DetailRow label="Mythic+ score" value={mythicPlus.score?.toLocaleString() || 'None yet'} />
        <DetailRow
          label="Highest key"
          value={
            mythicPlus.bestLevel
              ? `+${mythicPlus.bestLevel} ${mythicPlus.bestDungeonName ?? ''}`.trim()
              : 'None yet'
          }
        />
        <DetailRow label="Raid progress" value={formatRaidTopProgress(raidProgress)} />
        <DetailRow
          label="Vault this week"
          value={`${vaultSlotsOpen} of ${vaultSlotsTotal} slots`}
        />
      </PanelSection>
      {details.length > 0 && (
        <PanelSection title="Character">
          {details.map((detail) => (
            <DetailRow key={detail.label} label={detail.label} value={detail.value} />
          ))}
        </PanelSection>
      )}
    </>
  );
}

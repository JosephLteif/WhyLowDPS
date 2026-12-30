import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CharacterOverviewCard from './CharacterOverviewCard';

const row = (label: string) => screen.getByText(label).parentElement!;

describe('CharacterOverviewCard', () => {
  it('shows the season and character details', () => {
    render(
      <CharacterOverviewCard
        profile={{
          guild: { name: 'Chill Squad' },
          achievement_points: 12345,
          equipped_item_level: 720,
          average_item_level: 723,
        }}
        professions={{
          primaries: [
            { profession: { name: 'Alchemy' }, skill_points: 80, max_skill_points: 100 },
            { profession: { name: 'Herbalism' } },
          ],
          secondaries: [{ profession: { name: 'Cooking' }, skill_points: 75 }],
        }}
        mythicPlus={{ score: 1450, bestLevel: 10, bestDungeonName: 'Halls of Valor' }}
        raidProgress={{ difficulty: 'heroic', killed: 7, total: 9 }}
        vaultSlotsOpen={2}
        vaultSlotsTotal={6}
      />
    );

    expect(row('Mythic+ score')).toHaveTextContent('1,450');
    expect(row('Highest key')).toHaveTextContent('+10 Halls of Valor');
    expect(row('Raid progress')).toHaveTextContent('7 of 9 Heroic');
    expect(row('Vault this week')).toHaveTextContent('2 of 6 slots');
    expect(row('Guild')).toHaveTextContent('Chill Squad');
    expect(row('Average item level')).toHaveTextContent('723');
    expect(row('Achievement points')).toHaveTextContent('12,345');
    expect(row('Professions')).toHaveTextContent('Alchemy 80/100, Herbalism');
    expect(row('Secondary professions')).toHaveTextContent('Cooking 75');
  });

  it('leaves out details Blizzard does not send', () => {
    render(
      <CharacterOverviewCard
        profile={{ equipped_item_level: null, average_item_level: null, achievement_points: null }}
        professions={null}
        mythicPlus={{ score: null, bestLevel: null, bestDungeonName: null }}
        raidProgress={null}
        vaultSlotsOpen={0}
        vaultSlotsTotal={6}
      />
    );

    expect(row('Mythic+ score')).toHaveTextContent('None yet');
    expect(row('Raid progress')).toHaveTextContent('No kills yet');
    expect(screen.queryByText('Character')).not.toBeInTheDocument();
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument();
  });
});

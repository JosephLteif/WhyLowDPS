import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatsCard } from './CharacterPanel';

const row = (label: string) => screen.getByText(label).parentElement!;

describe('StatsCard', () => {
  it('shows the Versatility rating with its damage bonus as the percent', () => {
    render(
      <StatsCard statistics={{ versatility: 429, versatility_damage_done_bonus: 7.9444447 }} />
    );
    expect(row('Versatility')).toHaveTextContent(/^Versatility429 \(7\.94%\)$/);
  });

  it('shows only the Versatility rating when the bonus is missing', () => {
    render(<StatsCard statistics={{ versatility: 429 }} />);
    expect(row('Versatility')).toHaveTextContent(/^Versatility429$/);
  });

  it('shows the main stat the character uses, by name', () => {
    render(
      <StatsCard
        statistics={{
          strength: { effective: 265 },
          agility: { effective: 2217 },
          intellect: { effective: 620 },
        }}
      />
    );
    expect(row('Agility')).toHaveTextContent(/^Agility2,217$/);
    expect(screen.queryByText('620')).not.toBeInTheDocument();
  });

  it('shows real Haste instead of melee attack speed', () => {
    render(
      <StatsCard
        statistics={{
          melee_haste: { rating_normalized: 692, value: 57.967712 },
          spell_haste: { rating_normalized: 692, value: 21.51363 },
        }}
      />
    );
    expect(row('Haste')).toHaveTextContent('21.51%');
    expect(row('Haste')).not.toHaveTextContent('57.97%');
  });
});

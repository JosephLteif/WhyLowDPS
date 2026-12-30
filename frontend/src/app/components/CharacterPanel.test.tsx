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
});

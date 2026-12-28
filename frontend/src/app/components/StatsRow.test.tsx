import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StatSnapshot } from '../lib/stat-snapshot';
import StatsRow from './StatsRow';

const before: StatSnapshot = {
  primary: { key: 'intellect', label: 'Intellect', value: 2090 },
  stamina: { value: 16647 },
  crit: { rating: 624, percent: 18.57 },
  haste: { rating: 293, percent: 6.66 },
  mastery: { rating: 603, percent: 36.97 },
  versatility: { rating: null, percent: 3 },
};
const after: StatSnapshot = {
  ...before,
  primary: { key: 'intellect', label: 'Intellect', value: 2205 },
  crit: { rating: 594, percent: 17.91 },
  versatility: { rating: 100, percent: 4.85 },
};
const cell = (label: string) => screen.getByText(label).parentElement!;

describe('StatsRow', () => {
  it('shows plain values when there is nothing to compare with', () => {
    render(<StatsRow title="Your current stats" stats={before} />);
    expect(cell('Intellect')).toHaveTextContent(/^Intellect2,090$/);
    expect(cell('Crit')).toHaveTextContent(/^Crit18\.57%$/);
    expect(cell('Crit')).toHaveAttribute('title', '624 rating');
  });

  it('shows how each stat changed, with ratings in the tooltip', () => {
    render(<StatsRow title="Stats with this setup" stats={after} comparedWith={before} />);
    expect(screen.getByText('+115')).toHaveClass('text-emerald-400');
    expect(screen.getByText('-0.66%')).toHaveClass('text-red-400');
    expect(cell('Crit')).toHaveAttribute('title', '594 rating, was 624');
    expect(cell('Versatility')).toHaveTextContent('4.85%+1.85%');
    expect(cell('Haste')).toHaveTextContent('No change');
  });

  it('falls back to the rating, or a dash when a stat is missing', () => {
    render(
      <StatsRow
        title="Stats"
        stats={{ ...before, haste: { rating: 293, percent: null }, mastery: null, primary: null }}
        comparedWith={before}
      />
    );
    expect(cell('Haste')).toHaveTextContent(/^Haste293No change$/);
    expect(cell('Mastery')).toHaveTextContent(/^Mastery-$/);
    expect(cell('Main stat')).toHaveTextContent(/^Main stat-$/);
  });
});

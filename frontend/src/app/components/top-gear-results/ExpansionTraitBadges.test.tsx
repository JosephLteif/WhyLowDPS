import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TopGearResult } from '../../lib/types';
import ExpansionTraitBadges from './ExpansionTraitBadges';
import ResultRow from './ResultRow';

const TRAITS = {
  name: 'Test Folio',
  choices: [
    { name: 'Orbs', icon: 'x', changed: true },
    { name: 'Crit', changed: false },
  ],
};

describe('ExpansionTraitBadges', () => {
  it('lists the stored names, also when the season is long over', () => {
    render(<ExpansionTraitBadges traits={TRAITS} />);
    expect(screen.getByRole('list', { name: 'Test Folio' })).toHaveTextContent('Orbs (changed)');
    expect(screen.getByText('Crit')).toBeInTheDocument();
  });

  it('shows nothing for results without choices', () => {
    const { container } = render(<ExpansionTraitBadges traits={{ choices: 'x' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('labels a row that only changes the choices as current gear', () => {
    const result = {
      name: 'Combo 2',
      dps: 101,
      delta: 1,
      items: [{ item_id: 5, slot: 'head', is_kept: true }],
      expansion_traits: TRAITS,
    } as TopGearResult;
    render(
      <ResultRow
        result={result}
        maxDps={101}
        baseDps={100}
        baseAvgIlevel={0}
        isBest={false}
        itemInfoMap={{}}
        enchantInfoMap={{}}
        gemInfoMap={{}}
      />
    );
    expect(screen.getByText('Current gear')).toBeInTheDocument();
    expect(screen.getByText('Orbs')).toBeInTheDocument();
  });
});

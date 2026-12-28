import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GROUP_DPS } from '../lib/dps-metric';
import { DpsMetricProvider } from './DpsMetricContext';
import ResultBanner from './ResultBanner';
import ResultNotes from './ResultNotes';
import RankingsHeader from './top-gear-results/RankingsHeader';

describe('ResultNotes', () => {
  it('says nothing about a normal or unknown result', () => {
    const { container } = render(<ResultNotes result={{ rotation: 'auto_pilot' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names a rotation other than the best one', () => {
    render(<ResultNotes result={{ rotation: 'one_button' }} />);
    expect(screen.getByText('Rotation: One Button.')).toBeInTheDocument();
  });

  it('says so when SimC could not play the chosen rotation', () => {
    const { rerender } = render(<ResultNotes result={{ rotation_unsupported: 'one_button' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your SimC version cannot play One Button. This result uses the best rotation instead.'
    );
    rerender(
      <ResultNotes result={{ rotation: 'assisted_combat', rotation_unsupported: 'one_button' }} />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This result uses Assisted Combat instead.'
    );
  });

  it('adds the group value to a quick sim', () => {
    render(<ResultNotes result={{ group_dps: 1106667 }} />);
    expect(screen.getByText('Group DPS: 1,106,667.')).toBeInTheDocument();
  });

  it('labels a group ranking everywhere', () => {
    const { container } = render(
      <DpsMetricProvider value={GROUP_DPS}>
        <ResultNotes result={{ own_dps: 8753 }} />
        <ResultBanner name="Aug" value="1,106,667" stats={[]} />
        <RankingsHeader />
      </DpsMetricProvider>
    );
    expect(container).toHaveTextContent('Your own damage with current gear is 8,753 DPS.');
    expect(container).toHaveTextContent('1,106,667 Group DPS');
    expect(screen.getByText('Group DPS change')).toBeInTheDocument();
  });
});

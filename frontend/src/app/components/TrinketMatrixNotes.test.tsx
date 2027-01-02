import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import TrinketMatrixNotes from './TrinketMatrixNotes';

it('says nothing when every trinket was simmed', () => {
  const { container } = render(
    <TrinketMatrixNotes result={{ trinkets_not_paired: [], trinkets_above_target: [] }} />
  );
  expect(container).toBeEmptyDOMElement();
});

it('lists the trinkets that were left out and why', () => {
  render(
    <TrinketMatrixNotes
      result={{
        trinkets_not_paired: [
          { item_id: 1, name: 'Cosmic Bell', ilevel: 321 },
          { item_id: 2, name: 'Heart of Wind', ilevel: 308 },
        ],
        trinkets_above_target: [{ item_id: 3, name: 'Darkmoon Dominion: Hunt', ilevel: 292 }],
      }}
    />
  );
  expect(screen.getByText('2 trinkets were not paired.').parentElement).toHaveTextContent(
    'Cosmic Bell (321), Heart of Wind (308)'
  );
  expect(screen.getByText(/Darkmoon Dominion: Hunt \(292\)/)).toBeInTheDocument();
});

it('speaks of a single trinket', () => {
  render(
    <TrinketMatrixNotes
      result={{ trinkets_not_paired: [{ item_id: 1, name: 'Cosmic Bell', ilevel: 321 }] }}
    />
  );
  expect(screen.getByText('1 trinket was not paired.')).toBeInTheDocument();
});

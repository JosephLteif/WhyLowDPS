import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ExpansionTraits } from '../../lib/expansion-traits';
import ExpansionTraitSection from './ExpansionTraitSection';

const TRAITS: ExpansionTraits = {
  name: 'Test Folio',
  inExport: true,
  nodes: [
    {
      id: 1,
      equippedEntryId: 11,
      entries: [
        { id: 11, name: 'Fire', icon: '' },
        { id: 12, name: 'Orbs', icon: '' },
      ],
    },
    {
      id: 2,
      equippedEntryId: null,
      entries: [
        { id: 21, name: 'Overload', icon: '' },
        { id: 22, name: 'Echoes', icon: '' },
      ],
    },
  ],
};

describe('ExpansionTraitSection', () => {
  it('shows nothing when the system is not available', () => {
    const { container } = render(
      <ExpansionTraitSection traits={null} ticked={[12]} onChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('starts with only the equipped choice ticked and lists locked ones as text', () => {
    const onChange = vi.fn();
    render(<ExpansionTraitSection traits={TRAITS} ticked={[]} onChange={onChange} />);
    expect(screen.getByText('Using your current choices')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit test folio' }));

    expect(screen.getByRole('checkbox', { name: /Fire/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Fire/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Orbs' })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Echoes' })).not.toBeInTheDocument();
    expect(screen.getByText('Not unlocked yet: Overload, Echoes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Orbs' }));
    expect(onChange).toHaveBeenCalledWith([12]);
  });

  it('shows how many setups are compared', () => {
    render(<ExpansionTraitSection traits={TRAITS} ticked={[12, 99999]} onChange={vi.fn()} />);
    expect(screen.getByText('Comparing 2 setups, including your current one')).toBeInTheDocument();
  });

  it('says what is assumed when the export has no choices', () => {
    render(
      <ExpansionTraitSection
        traits={{ ...TRAITS, inExport: false }}
        ticked={[]}
        onChange={vi.fn()}
      />
    );
    expect(screen.getByText('Not in your SimC export')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit test folio' }));
    expect(screen.getByText(/We assume you haven't unlocked Test Folio yet/)).toBeInTheDocument();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import SimcProfileDropdown from './SimcProfileDropdown';

type Props = ComponentProps<typeof SimcProfileDropdown>;

const saved = {
  id: 'a',
  name: 'Alice',
  realm: 'illidan',
  region: 'us',
  class: 'mage',
  spec: 'frost',
} as unknown as Props['bnetProfiles'][number];

function setup(overrides: Partial<Props>) {
  const props = {
    historyDropdownRef: createRef<HTMLDivElement>(),
    historyDropdownOpen: true,
    setHistoryDropdownOpen: vi.fn(),
    selectedProfileMeta: null,
    historyTab: 'saved',
    setHistoryTab: vi.fn(),
    bnetProfiles: [saved],
    simcInputHistory: ['mage="Alice"\nspec=frost\nregion=us\nserver=illidan\nlevel=90'],
    selectedSavedId: null,
    selectedHistoryIdx: null,
    onSelectSavedProfile: vi.fn(),
    onRequestDeleteSavedProfile: vi.fn(),
    onSelectHistoryProfile: vi.fn(),
    onDeleteHistoryProfile: vi.fn(),
    onClearHistory: vi.fn(),
    ...overrides,
  } as unknown as Props;
  render(<SimcProfileDropdown {...props} />);
  return props;
}

describe('SimcProfileDropdown', () => {
  it('selects a saved character by clicking its class', () => {
    const props = setup({});
    fireEvent.click(screen.getByText('Frost Mage'));
    expect(props.onSelectSavedProfile).toHaveBeenCalledWith(saved);
  });

  it('selects a recent export by clicking its class', () => {
    const props = setup({ historyTab: 'history' });
    fireEvent.click(screen.getByText('Frost Mage'));
    expect(props.onSelectHistoryProfile).toHaveBeenCalledWith(0);
  });

  it('does not select a character when deleting it', () => {
    const props = setup({});
    fireEvent.click(screen.getByRole('button', { name: 'Delete profile' }));
    expect(props.onRequestDeleteSavedProfile).toHaveBeenCalledWith('a');
    expect(props.onSelectSavedProfile).not.toHaveBeenCalled();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CharacterPageTabs from './CharacterPageTabs';

describe('CharacterPageTabs', () => {
  it('shows a live value on each tab and marks the open one', () => {
    const onChange = vi.fn();
    render(
      <CharacterPageTabs
        value="raiding"
        onChange={onChange}
        details={{
          profile: '306 item level',
          raiding: '7 of 9 Heroic',
          mythic: '2,954 score',
          vault: '0 of 6 slots open',
        }}
      />
    );

    const raiding = screen.getByRole('button', { name: /Raiding.*7 of 9 Heroic/ });
    expect(raiding).toHaveAttribute('aria-current', 'page');
    const vault = screen.getByRole('button', { name: /Vault.*0 of 6 slots open/ });
    expect(vault).not.toHaveAttribute('aria-current');
    fireEvent.click(vault);
    expect(onChange).toHaveBeenCalledWith('vault');
  });
});

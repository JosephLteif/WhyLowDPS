import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ToggleOptionCard from './ToggleOptionCard';

describe('ToggleOptionCard', () => {
  it('names and describes its switch', () => {
    render(
      <ToggleOptionCard
        checked
        onToggle={vi.fn()}
        title="Copy enchants"
        description="Use your equipped enchants"
      />
    );
    const button = screen.getByRole('button', { name: 'Copy enchants' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAccessibleDescription('Use your equipped enchants');
  });
});

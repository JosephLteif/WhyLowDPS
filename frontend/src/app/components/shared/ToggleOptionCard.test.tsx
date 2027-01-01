import { fireEvent, render, screen } from '@testing-library/react';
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

  it('keeps the controls in its note apart from the switch', () => {
    const onToggle = vi.fn();
    const onNote = vi.fn();
    render(
      <ToggleOptionCard
        checked={false}
        onToggle={onToggle}
        title="Catalyst"
        description="Convert items"
        note={<button onClick={onNote}>Use Global</button>}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use Global' }));
    expect(onNote).toHaveBeenCalledOnce();
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('cannot be flipped while disabled', () => {
    const onToggle = vi.fn();
    render(
      <ToggleOptionCard
        checked={false}
        onToggle={onToggle}
        title="Copy"
        description="Off"
        disabled
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(onToggle).not.toHaveBeenCalled();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RotationOptions from './RotationOptions';

const context = vi.hoisted(() => ({
  rotation: '',
  setRotation: vi.fn(),
  simcInput: 'mage="A"\nspec=fire\n',
}));
vi.mock('./SimContext', () => ({ useSimContext: () => context }));

describe('RotationOptions', () => {
  beforeEach(() => {
    context.rotation = '';
    context.simcInput = 'mage="A"\nspec=fire\n';
    context.setRotation.mockClear();
  });

  it('shows the choice in the summary and saves a new one', () => {
    render(<RotationOptions />);
    expect(screen.getByRole('button', { name: 'Edit rotation' })).toBeInTheDocument();
    expect(screen.queryByText(/lines are\s+ignored/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit rotation' }));
    expect(screen.getByRole('radio', { name: /Best rotation/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Assisted Combat/ }));
    expect(context.setRotation).toHaveBeenCalledWith('assisted_combat');
  });

  it('warns that custom action lines are ignored', () => {
    context.rotation = 'one_button';
    render(<RotationOptions />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit rotation' }));
    expect(screen.getByText(/Expect lower DPS/)).toHaveTextContent(
      'Custom actions= lines are ignored while this is on.'
    );
  });

  it('is hidden for healers', () => {
    context.simcInput = 'priest="A"\nspec=holy\n';
    const { container } = render(<RotationOptions />);
    expect(container).toBeEmptyDOMElement();
  });
});

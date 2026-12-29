import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CustomSelect from './CustomSelect';

describe('CustomSelect', () => {
  it('is a normal select when no option has a picture', () => {
    const onChange = vi.fn();
    const options = [
      { value: 'a', label: 'First' },
      { value: 'b', label: 'Second' },
    ];
    render(<CustomSelect ariaLabel="Stats" value="" options={options} onChange={onChange} />);
    const select = screen.getByRole('combobox', { name: 'Stats' });
    expect(select).toHaveDisplayValue('Select option...');
    fireEvent.change(select, { target: { value: 'b' } });
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('moves through options with pictures by keyboard, and Escape closes only the list', () => {
    const onChange = vi.fn();
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    const options = [
      { value: '', label: 'None' },
      { value: 'g', label: 'Ruby', icon: 'ruby' },
    ];
    render(<CustomSelect ariaLabel="Gem" value="" options={options} onChange={onChange} />);
    const button = screen.getByRole('button', { name: 'Gem: None' });
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'None' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'Ruby' })).toHaveFocus();

    onWindowKey.mockClear();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });
});

import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OptionEntry } from '../../lib/sim-options-catalog';
import ConsumableMultiSelect from './ConsumableMultiSelect';

const option = (token: string, label: string, craftingQuality?: number): OptionEntry =>
  ({ key: token, token, label, icon: '', craftingQuality }) as OptionEntry;
const flasks = [
  option('sun_1', 'Sun (Silver)', 1),
  option('sun_2', 'Sun (Gold)', 2),
  option('knights_1', 'Knights (Silver)', 1),
  option('knights_2', 'Knights (Gold)', 2),
];
const runes = [option('void', 'Void-Touched')];
const foods = Array.from({ length: 12 }, (_, i) => option(`food_${i}x`, `Food ${i}x`));

function Picker() {
  const [flask, setFlask] = useState<string[]>([]);
  const [rune, setRune] = useState<string[]>([]);
  const [food, setFood] = useState<string[]>([]);
  return (
    <>
      <ConsumableMultiSelect
        total="Total"
        qualityStorageKey="quality"
        groups={[
          { key: 'flask', title: 'Flask', options: flasks, selected: flask, onChange: setFlask },
          { key: 'rune', title: 'Rune', options: runes, selected: rune, onChange: setRune },
          { key: 'food', title: 'Food', options: foods, selected: food, onChange: setFood },
        ]}
      />
      <output aria-label="chosen">{[...flask, ...rune, ...food].sort().join(' ')}</output>
    </>
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const chosen = () => screen.getByLabelText('chosen').textContent;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<Picker />);
});

describe('ConsumableMultiSelect', () => {
  it('starts an item at gold and sets the quality per item', () => {
    expect(screen.queryByRole('button', { name: 'Silver: Sun' })).toBeNull();
    click('Sun');
    click('Knights');
    expect(chosen()).toBe('knights_2 sun_2');
    click('Silver: Sun');
    expect(chosen()).toBe('knights_2 sun_1 sun_2');
    click('Gold: Sun');
    expect(chosen()).toBe('knights_2 sun_1');
    // Without any quality left, the item is no longer chosen.
    click('Silver: Sun');
    expect(chosen()).toBe('knights_2');
    expect(screen.getByRole('button', { name: 'Sun' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the quality before anything is chosen, and uses it for new choices', () => {
    expect(screen.getByRole('button', { name: 'Gold' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled();
    click('Silver');
    expect(screen.getByRole('button', { name: 'Silver' })).toHaveAttribute('aria-pressed', 'true');
    click('Sun');
    expect(chosen()).toBe('sun_1');
    click('Both');
    click('Knights');
    expect(chosen()).toBe('knights_1 knights_2 sun_1 sun_2');
    // Remembered for the next visit.
    expect(localStorage.getItem('quality')).toBe('0');
  });

  it('sets the quality of everything chosen and leaves items without one alone', () => {
    click('Sun');
    click('Void-Touched');
    click('Silver');
    expect(chosen()).toBe('sun_1 void');
    click('Both');
    expect(chosen()).toBe('sun_1 sun_2 void');
    click('Clear all');
    expect(chosen()).toBe('');
  });

  it('keeps what was chosen when selecting all', () => {
    click('Sun');
    click('Silver: Sun');
    click('Gold: Sun');
    click('Select all: Flask');
    expect(chosen()).toBe('knights_2 sun_1');
    click('Clear: Flask');
    expect(chosen()).toBe('');
  });

  it('shortens a long list without hiding what is chosen', () => {
    expect(screen.queryByRole('button', { name: 'Food 9x' })).toBeNull();
    click('Show 6 more');
    click('Food 9x');
    click('Show fewer');
    expect(screen.queryByRole('button', { name: 'Food 8x' })).toBeNull();
    // Stays in place after it is unticked, so a misclick is easy to undo.
    click('Food 9x');
    expect(screen.getByRole('button', { name: 'Food 9x' })).toBeInTheDocument();
  });
});

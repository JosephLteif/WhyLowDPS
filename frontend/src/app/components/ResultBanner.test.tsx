import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CLASS_COLORS } from '../lib/types';
import ResultBanner, { classColorFromLabel } from './ResultBanner';

describe('classColorFromLabel', () => {
  it('reads the class from a spec label', () => {
    expect(classColorFromLabel('Frost Mage')).toBe(CLASS_COLORS.mage);
    expect(classColorFromLabel('Frost Death Knight')).toBe(CLASS_COLORS.death_knight);
    expect(classColorFromLabel('Havoc Demon Hunter')).toBe(CLASS_COLORS.demon_hunter);
    expect(classColorFromLabel('death_knight')).toBe(CLASS_COLORS.death_knight);
  });

  it('has no colour for an unknown class', () => {
    expect(classColorFromLabel('Unknown')).toBeUndefined();
    expect(classColorFromLabel(undefined)).toBeUndefined();
  });
});

describe('ResultBanner', () => {
  it('reads as who, how much, then what to do', () => {
    const { container } = render(
      <ResultBanner
        name="Alice"
        playerClass="Frost Mage"
        value="13,466"
        stats={[{ label: 'Targets', value: '1 boss' }]}
      >
        <p>Equip the helm</p>
      </ResultBanner>
    );
    expect(container.textContent).toMatch(/Alice.*Frost Mage.*13,466 DPS.*Equip the helm.*Targets/);
    expect(screen.getByText('1 boss')).toBeInTheDocument();
  });
});

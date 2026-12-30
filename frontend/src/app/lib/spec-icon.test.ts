import { describe, expect, it } from 'vitest';
import { specLook } from './spec-icon';
import { CLASS_COLORS, CLASS_SPECS, specDisplayName } from './types';

describe('specLook', () => {
  it('reads the spec and class from a SimC label', () => {
    expect(specLook('Unholy Death Knight')?.icon).toBe('spell_deathknight_unholypresence');
    expect(specLook('Beast Mastery Hunter')?.icon).toBe('ability_hunter_bestialdiscipline');
  });

  it('does not read a demon hunter as a hunter', () => {
    expect(specLook('Havoc Demon Hunter')?.icon).toBe('ability_demonhunter_specdps');
    expect(specLook('Havoc Demon Hunter')?.color).toContain(CLASS_COLORS.demonhunter);
  });

  it('has a spec icon for every known spec', () => {
    for (const [className, specs] of Object.entries(CLASS_SPECS)) {
      for (const spec of specs) {
        const label = `${specDisplayName(spec)} ${specDisplayName(className)}`;
        expect(specLook(label)?.icon, label).not.toBe(`classicon_${className.replace('_', '')}`);
      }
    }
  });

  it('falls back to the class icon, and to nothing without a known class', () => {
    expect(specLook('Mage')?.icon).toBe('classicon_mage');
    expect(specLook('Something Else')).toBeNull();
    expect(specLook(null)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { effectiveRotation, findRotation, supportsRotationChoice } from './rotation';

const character = (className: string, spec: string) =>
  `${className}="Alice"\nlevel=80\nspec=${spec}\nserver=illidan\nregion=us\n`;

describe('rotation', () => {
  it('reads unknown and malformed saved values as the best rotation', () => {
    for (const value of ['auto_pilot', '', null, undefined, 3]) {
      expect(findRotation(value).label).toBe('Best rotation');
    }
    expect(findRotation('one_button').label).toBe('One Button');
  });

  it('is not offered to healers, and drops their saved choice', () => {
    expect(supportsRotationChoice(character('paladin', 'holy'))).toBe(false);
    expect(supportsRotationChoice(character('shaman', 'restoration'))).toBe(false);
    expect(effectiveRotation('one_button', character('priest', 'discipline'))).toBe('');
  });

  it('is offered to damage specs, tanks, unknown specs and before an export is pasted', () => {
    expect(effectiveRotation('one_button', character('mage', 'fire'))).toBe('one_button');
    expect(supportsRotationChoice(character('paladin', 'protection'))).toBe(true);
    expect(supportsRotationChoice(character('tinker', 'gadgets'))).toBe(true);
    expect(supportsRotationChoice('')).toBe(true);
    expect(effectiveRotation('auto_pilot', character('mage', 'fire'))).toBe('');
  });
});

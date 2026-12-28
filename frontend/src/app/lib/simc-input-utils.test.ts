import { describe, expect, it } from 'vitest';
import {
  missingGearWarning,
  normalizeClipboardTextPayload,
  splitSimcProfiles,
  validateChecksum,
  hasTalents,
} from './simc-input-utils';
import { SAMPLE_CHARACTER_SIMC } from './sample-character';

describe('simc input utilities', () => {
  it('finds talents in one string or split by tree', () => {
    expect(hasTalents('mage="A"\ntalents=CAEA')).toBe(true);
    expect(hasTalents('mage="A"\nclass_talents=1:1\nspec_talents=2:1')).toBe(true);
    expect(hasTalents('mage="A"\ntalents=\nspec=frost')).toBe(false);
    expect(hasTalents('mage="A"\n# talents=CAEA')).toBe(false);
  });

  it('warns about a cut-off export but not a full one', () => {
    expect(missingGearWarning(SAMPLE_CHARACTER_SIMC)).toBeNull();
    const cutOff = SAMPLE_CHARACTER_SIMC.split('\n').slice(0, 11).join('\n');
    expect(missingGearWarning(cutOff)).toMatch(/^\d+ gear slots are empty/);
  });

  it('warns when only the weapon is missing, ignoring bag items', () => {
    const noWeapon = SAMPLE_CHARACTER_SIMC.replace(/^main_hand=/m, '# main_hand=');
    expect(missingGearWarning(noWeapon)).toMatch(/no weapon/);
  });

  it('validates valid and invalid checksum blocks', () => {
    const body = 'warrior="Test"\nlevel=80\n';
    expect(validateChecksum(`${body}# Checksum: 6e0007f9`)).toBe('valid');
    expect(validateChecksum(`${body}# Checksum: deadbeef`)).toBe('invalid');
    expect(validateChecksum(body)).toBeNull();
  });

  it('splits clipboard text into recognizable SimC profiles only', () => {
    const input = [
      'warrior="One"',
      'level=80',
      '# Checksum: deadbeef',
      'not a profile',
      'mage="Two"',
      'talents=abc',
    ].join('\n');

    expect(splitSimcProfiles(input)).toEqual([
      'warrior="One"\nlevel=80\n# Checksum: deadbeef',
      'not a profile\nmage="Two"\ntalents=abc',
    ]);
  });

  it('normalizes clipboard payload variants', () => {
    expect(normalizeClipboardTextPayload('raw')).toBe('raw');
    expect(normalizeClipboardTextPayload({ text: 'wrapped' })).toBe('wrapped');
    expect(normalizeClipboardTextPayload({ text: 123 })).toBe('');
    expect(normalizeClipboardTextPayload(null)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { parseCharacterInfo } from '@/lib/simc-parser';
import { SAMPLE_CHARACTER_SIMC } from './sample-character';

describe('sample character', () => {
  it('reads as a complete character with something to compare', () => {
    const info = parseCharacterInfo(SAMPLE_CHARACTER_SIMC);
    expect(info?.kind).toBe('character');
    expect(info).toMatchObject({ name: 'Sample Mage', spec: 'frost', level: '90' });
    // A stored talent code stops working when the talent trees change.
    expect(SAMPLE_CHARACTER_SIMC).not.toMatch(/^talents=/m);
    const [equipped, bags] = SAMPLE_CHARACTER_SIMC.split('### Gear from Bags');
    expect(equipped.match(/^\w+=,id=\d+/gm)?.length).toBeGreaterThanOrEqual(15);
    expect(bags.match(/^# \w+=,id=\d+/gm)?.length).toBeGreaterThanOrEqual(3);
  });
});

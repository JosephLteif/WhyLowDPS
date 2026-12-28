import { describe, expect, it } from 'vitest';
import { decodeHeader, isTalentLayoutCompatible } from './talentDecode';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Build an export string: 152 header bits followed by the given node bits. */
function exportString(nodeBits: string): string {
  const bits = '0'.repeat(152) + nodeBits;
  let out = '';
  for (let i = 0; i < bits.length; i += 6) {
    const chunk = bits.slice(i, i + 6).padEnd(6, '0');
    out += ALPHABET[[...chunk].reduce((sum, bit, index) => sum + (Number(bit) << index), 0)];
  }
  return out;
}

const nodes = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const check = (nodeBits: string, count: number) => {
  const header = decodeHeader(exportString(nodeBits));
  return isTalentLayoutCompatible(header.bits, header.offset, nodes(count));
};
// One fully ranked, purchased, non-choice node: selected, purchased, not partial, not a choice.
const FULL = '1100';

describe('isTalentLayoutCompatible', () => {
  it('accepts a string made for the current tree, including zero padding', () => {
    expect(check(FULL.repeat(10), 10)).toBe(true);
    expect(check(`${FULL.repeat(10)}000000000`, 10)).toBe(true);
  });

  it('rejects a string that still has selections after the last node', () => {
    expect(check(FULL.repeat(10), 7)).toBe(false);
  });

  it('rejects a string that ends before the last node', () => {
    expect(check(FULL.repeat(10), 30)).toBe(false);
  });

  it('reads partial ranks, choices and granted nodes at their own width', () => {
    const partial = '111' + '010000' + '0';
    const choice = '1101' + '10';
    const granted = '10';
    expect(check(partial + choice + granted + FULL, 4)).toBe(true);
    expect(check(partial + choice + granted + FULL, 3)).toBe(false);
  });

  it('rejects a shifted string that still ends cleanly', () => {
    const node = (id: number, type: 'single' | 'choice', maxRanks = 1) => ({
      id,
      type,
      maxRanks,
      entries: type === 'choice' ? [{}, {}] : [{}],
    });
    const spec = [node(1, 'single', 2), node(2, 'choice')];
    const compatible = (nodeBits: string) => {
      const header = decodeHeader(exportString(nodeBits));
      return isTalentLayoutCompatible(header.bits, header.offset, nodes(4), spec);
    };
    expect(compatible(FULL + '1101' + '10' + '00')).toBe(true);
    expect(compatible('0' + '0' + FULL)).toBe(false); // node 3 is from another spec
    expect(compatible(FULL + FULL + '00')).toBe(false); // node 2 needs a choice
    expect(compatible('1101' + '10' + '000')).toBe(false); // node 1 has no choice
    expect(compatible('111' + '110000' + '0' + '000')).toBe(false); // 3 ranks of 2
  });
});

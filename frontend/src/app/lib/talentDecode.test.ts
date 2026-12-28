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
});

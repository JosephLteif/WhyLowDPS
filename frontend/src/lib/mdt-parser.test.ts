import * as pako from 'pako';
import { describe, expect, it } from 'vitest';
import { isMdtString, parseMdtString } from './mdt-parser';

function parseRoute(text: string) {
  const route = parseMdtString(text);
  return route?.kind === 'dungeon' ? route : null;
}

/** Minimal CBOR writer covering the types MDT exports use. */
function cbor(value: unknown, textAsBytes = false): number[] {
  const head = (major: number, n: number): number[] =>
    n < 24
      ? [(major << 5) | n]
      : n < 256
        ? [(major << 5) | 24, n]
        : [(major << 5) | 25, n >> 8, n & 255];
  if (value === null) return [0xf6];
  if (typeof value === 'boolean') return [value ? 0xf5 : 0xf4];
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return value < 0 ? head(1, -1 - value) : head(0, value);
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, value);
    return [0xfb, ...bytes];
  }
  if (typeof value === 'string') {
    const bytes = [...new TextEncoder().encode(value)];
    return [...head(textAsBytes ? 2 : 3, bytes.length), ...bytes];
  }
  if (Array.isArray(value)) {
    return [...head(4, value.length), ...value.flatMap((entry) => cbor(entry, textAsBytes))];
  }
  const entries = value instanceof Map ? [...value] : Object.entries(value as object);
  return [
    ...head(5, entries.length),
    ...entries.flatMap(([k, v]) => [...cbor(k, textAsBytes), ...cbor(v, textAsBytes)]),
  ];
}

function exportV2(preset: unknown, textAsBytes = false): string {
  const packed = pako.deflateRaw(new Uint8Array(cbor(preset, textAsBytes)));
  return `!~MDT2~${btoa(String.fromCharCode(...packed))}`;
}

const preset = {
  text: 'My route',
  week: 3,
  difficulty: 12,
  value: {
    currentDungeonIdx: 160,
    pulls: [
      new Map<unknown, unknown>([
        [2, [1, 3]],
        [5, [4]],
        ['color', 'ff3eff'],
      ]),
      [[1, 2, 3]],
    ],
  },
};

describe('MDT routes', () => {
  it.each([false, true])('reads the current v2 export format (byte strings: %s)', (textAsBytes) => {
    const text = exportV2(preset, textAsBytes);
    expect(isMdtString(text)).toBe(true);

    const route = parseRoute(text);
    expect(route?.dungeon).toBe('Murder Row');
    expect(route?.level).toBe('12');
    expect(route?.pulls.map((pull) => [pull.pull, pull.enemies])).toEqual([
      [
        '01',
        [
          { name: 'MDT Enemy 2', count: 2 },
          { name: 'MDT Enemy 5', count: 1 },
        ],
      ],
      ['02', [{ name: 'MDT Enemy 1', count: 3 }]],
    ]);
  });

  it.each([
    [11, 'Seat of the Triumvirate'],
    [17, "Kings' Rest"],
    [20, 'Temple of Sethraliss'],
    [42, 'Ruby Life Pools'],
    [45, "Algeth'ar Academy"],
    [115, 'Priory of the Sacred Flame'],
    [164, 'Altar of Fangs'],
  ])('names dungeon index %i', (index, name) => {
    const text = exportV2({ value: { currentDungeonIdx: index, pulls: [] } });
    expect(parseRoute(text)?.dungeon).toBe(name);
  });

  it('reads routes with drawings, whose coordinates can be 16-bit numbers', () => {
    // {"value": {"currentDungeonIdx": 160, "pulls": [], "x": <half float 12.5>}}
    const key = (text: string) => [0x60 | text.length, ...new TextEncoder().encode(text)];
    const bytes = [
      ...[0xa1, ...key('value'), 0xa3],
      ...[...key('currentDungeonIdx'), 0x18, 160],
      ...[...key('pulls'), 0x80],
      ...[...key('x'), 0xf9, 0x4a, 0x40],
    ];
    const packed = pako.deflateRaw(new Uint8Array(bytes));
    const text = `!~MDT2~${btoa(String.fromCharCode(...packed))}`;
    expect(parseRoute(text)?.dungeon).toBe('Murder Row');
  });

  it('reads the older v1 export format', () => {
    const lua =
      '^1^T^Sdifficulty^N10^Svalue^T^ScurrentDungeonIdx^N42^Spulls^T^N1^T^N3^T^N1^N2^N2^N5^t^t^t^t^t^^';
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()';
    let bits = 0;
    let count = 0;
    let encoded = '';
    for (const byte of pako.deflateRaw(new TextEncoder().encode(lua))) {
      bits |= byte << count;
      count += 8;
      while (count >= 6) {
        encoded += alphabet[bits & 63];
        bits >>>= 6;
        count -= 6;
      }
    }
    if (count > 0) encoded += alphabet[bits & 63];

    const route = parseRoute(`!${encoded}`);
    expect(route?.dungeon).toBe('Ruby Life Pools');
    expect(route?.level).toBe('10');
    expect(route?.pulls[0].enemies).toEqual([{ name: 'MDT Enemy 3', count: 2 }]);
  });

  it('falls back to a neutral label for a dungeon it does not know', () => {
    const text = exportV2({ value: { currentDungeonIdx: 999, pulls: [] } });
    expect(parseRoute(text)?.dungeon).toBe('MDT Dungeon 999');
  });

  it('rejects damaged v2 exports', () => {
    expect(parseMdtString('!~MDT2~AAAA')).toBeNull();
  });
});

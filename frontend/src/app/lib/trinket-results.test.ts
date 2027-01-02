import { describe, expect, it } from 'vitest';
import {
  analyzeTrinketResults,
  formatSignedNumber,
  getTrinketVerdict,
  pairKeeps,
  trinketOutcome,
  type TrinketSimResult,
} from './trinket-results';

const KEPT = { item_id: 1, name: 'Gaze', ilevel: 298, is_kept: true, origin: 'equipped' };
const WORN = { item_id: 2, name: 'Lightspire', ilevel: 321 };
const current: TrinketSimResult = {
  name: 'Currently Equipped',
  dps: 100_000,
  delta: 0,
  items: [
    { ...KEPT, slot: 'trinket1' },
    { ...WORN, slot: 'trinket2', is_kept: true },
  ],
};
const item = (id: number, name: string, extra = {}) => ({
  item_id: id,
  name,
  ilevel: 321,
  is_kept: false,
  origin: 'bags',
  ...extra,
});

function pair(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
  delta: number
): TrinketSimResult {
  return {
    name: `${left.name} + ${right.name}`,
    dps: 100_000 + delta,
    delta,
    items: [
      { ...left, slot: 'trinket1' },
      { ...right, slot: 'trinket2' },
      { heatmap_kind: 'trinket' },
    ],
  };
}

// An error of 100 DPS puts the margin for a difference at about 277 DPS.
const dpsError = 100;

describe('analyzeTrinketResults', () => {
  it('ranks the other trinkets when one slot is locked', () => {
    const analysis = analyzeTrinketResults(
      [
        current,
        pair(KEPT, item(3, 'Heart'), 2_500),
        pair(KEPT, item(4, 'Guillotine'), 3_800),
        pair(KEPT, item(2, 'Lightspire'), 400),
      ],
      { dpsError }
    );
    expect(analysis.locked?.name).toBe('Gaze');
    expect(analysis.equipped.map((trinket) => trinket.name)).toEqual(['Gaze', 'Lightspire']);
    expect(analysis.rows.map((row) => [row.rank, row.trinket.name])).toEqual([
      [1, 'Guillotine'],
      [2, 'Heart'],
      [3, 'Lightspire'],
    ]);
    // The pair you already wear cannot beat itself.
    expect(analysis.rows[2].trinket.equipped).toBe(true);
    expect(trinketOutcome(analysis.rows[2].partners[0].pair)).toBe('even');
  });

  it('lists each trinket once, with its partners best first, when nothing is locked', () => {
    const [a, b, c] = [item(3, 'A'), item(4, 'B'), item(5, 'C')];
    const analysis = analyzeTrinketResults([
      current,
      pair(a, b, 900),
      pair(a, c, 1_500),
      pair(b, c, 300),
    ]);
    expect(analysis.locked).toBeNull();
    expect(analysis.rows).toHaveLength(3);
    const rowB = analysis.rows.find((row) => row.trinket.name === 'B');
    expect(rowB?.partners.map((p) => [p.trinket.name, p.pair.delta])).toEqual([
      ['A', 900],
      ['C', 300],
    ]);
  });

  it('keeps the best result of a pair that was simmed in several stages', () => {
    const analysis = analyzeTrinketResults([
      pair(KEPT, item(3, 'Heart'), 90),
      pair(KEPT, item(3, 'Heart'), 120),
    ]);
    expect(analysis.pairs.map((entry) => entry.delta)).toEqual([120]);
  });

  it('treats a better version of a worn trinket as a new one', () => {
    const analysis = analyzeTrinketResults([
      current,
      pair(KEPT, item(2, 'Lightspire', { ilevel: 334 }), 700),
    ]);
    expect(analysis.rows[0].trinket.equipped).toBe(false);
  });

  it('leaves out old seasons unless asked', () => {
    const results = [
      pair(KEPT, item(3, 'New', { current_season: true }), 10),
      pair(KEPT, item(4, 'Old', { current_season: false }), 20),
    ];
    expect(analyzeTrinketResults(results).rows.map((row) => row.trinket.name)).toEqual(['New']);
    expect(analyzeTrinketResults(results, { includeOldSeasons: true }).rows).toHaveLength(2);
  });
});

describe('getTrinketVerdict', () => {
  const verdict = (...deltas: number[]) =>
    getTrinketVerdict(
      analyzeTrinketResults(
        [current, ...deltas.map((delta, i) => pair(KEPT, item(10 + i, `T${i}`), delta))],
        { dpsError }
      )
    );

  it('names a clear upgrade and counts the ones that are about as good', () => {
    const result = verdict(2_000, 1_900, 500);
    expect(result).toMatchObject({ kind: 'upgrade', title: 'Best trinket' });
    expect(result.detail).toContain('1 other trinket is about as good');
  });

  it('prefers a sure gain over a higher one that can be luck', () => {
    const lucky = { ...pair(KEPT, item(3, 'Lucky'), 500), dps_error: 300 };
    const sure = { ...pair(KEPT, item(4, 'Sure'), 450), dps_error: 50 };
    const result = getTrinketVerdict(
      analyzeTrinketResults([current, lucky, sure], { dpsError: 50 })
    );
    expect(result).toMatchObject({ kind: 'upgrade', best: { delta: 450 } });
    expect(result.detail).toContain('1 other trinket is about as good');
  });

  it('keeps the locked trinket even when the sim reports it at another item level', () => {
    const analysis = analyzeTrinketResults(
      [current, pair({ ...KEPT, ilevel: 299 }, item(3, 'Heart'), 2_500)],
      { dpsError }
    );
    const [gaze, lightspire] = analysis.equipped;
    expect(pairKeeps(analysis.pairs[0], gaze, analysis.locked)).toBe(true);
    expect(pairKeeps(analysis.pairs[0], lightspire, analysis.locked)).toBe(false);
  });

  it('does not call a gain inside the margin of error an upgrade', () => {
    expect(verdict(200)).toMatchObject({ kind: 'close', title: 'Too close to call' });
  });

  it('says to keep the worn trinkets when nothing beats them', () => {
    expect(verdict(-50, -1_153)).toMatchObject({ kind: 'keep', title: 'Keep your trinkets' });
    expect(verdict(-50).detail).toContain('about equal, 50 DPS behind');
    expect(verdict(-1_153).detail).toContain('closest is 1,153 DPS behind');
  });

  it('has no advice when only the worn pair was simmed', () => {
    const analysis = analyzeTrinketResults([current, pair(KEPT, item(2, 'Lightspire'), 300)]);
    expect(getTrinketVerdict(analysis).kind).toBe('none');
  });
});

it('formats changes with a sign', () => {
  expect([1234.4, -1234.4, 0.2].map(formatSignedNumber)).toEqual(['+1,234', '−1,234', '0']);
});

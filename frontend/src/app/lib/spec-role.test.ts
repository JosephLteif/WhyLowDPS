import { describe, expect, it } from 'vitest';
import { RolePool, specToRole } from './spec-role';
import { SPEC_ID_TO_NAME } from './types';

function specsWithRole(role: RolePool): string[] {
  return Object.entries(SPEC_ID_TO_NAME)
    .filter(([id]) => specToRole(Number(id)) === role)
    .map(([, name]) => name)
    .sort();
}

describe('specToRole', () => {
  it('counts every healing spec as a healer, including Discipline', () => {
    expect(specToRole(256)).toBe(RolePool.Healer);
    expect(specsWithRole(RolePool.Healer)).toEqual([
      'discipline',
      'holy',
      'holy',
      'mistweaver',
      'preservation',
      'restoration',
      'restoration',
    ]);
  });

  it('counts every tank spec as a tank', () => {
    expect(specsWithRole(RolePool.Tank)).toEqual([
      'blood',
      'brewmaster',
      'guardian',
      'protection',
      'protection',
      'vengeance',
    ]);
  });

  it('counts other and unknown specs as damage', () => {
    expect(specToRole(258)).toBe(RolePool.Dps);
    expect(specToRole(0)).toBe(RolePool.Dps);
  });
});

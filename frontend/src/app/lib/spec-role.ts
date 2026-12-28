export enum RolePool {
  Dps = 'dps',
  Tank = 'tank',
  Healer = 'healer',
}

const TANK_SPEC_IDS = new Set([66, 73, 104, 250, 268, 581]);
const HEALER_SPEC_IDS = new Set([65, 105, 256, 257, 264, 270, 1468]);

/** Specs that are not listed, such as ones added in a new season, count as damage. */
export function specToRole(specId: number): RolePool {
  if (TANK_SPEC_IDS.has(specId)) return RolePool.Tank;
  if (HEALER_SPEC_IDS.has(specId)) return RolePool.Healer;
  return RolePool.Dps;
}

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { GameContext } from '../lib/api';
import type { SeasonConfigResponse } from '../lib/types';
import {
  buildDropSources,
  defaultSourceSelection,
  type DropSource,
  getCraftedLevels,
  pickSourceChoice,
  prepareSourceDrops,
  repairSelection,
} from './drop-sources';
import type { DropItem, Instance, UpgradeTracks } from './types';

const feeds = JSON.parse(
  readFileSync(
    resolve(process.cwd(), '../backend/core/src/item_db/testdata/season-pools.json'),
    'utf8'
  )
) as Record<string, { instances: Instance[] }>;

const track = (start: number) =>
  [1, 2, 3].map((level) => ({
    level,
    max_level: 3,
    ilvl: start + level,
    bonus_id: start * 10 + level,
    quality: 4,
  }));
const tracks: UpgradeTracks = { Champion: track(100), Hero: track(200), Myth: track(300) };
const row = (key: string, name: string, level = 1, raidOnly = false) => ({
  key,
  label: key,
  track: name,
  level,
  sortOrder: 1,
  raidOnly,
});
const season: SeasonConfigResponse = {
  season: '',
  raid_difficulties: [],
  dungeon_categories: [],
  source_tracks: {
    delves: [row('champion', 'Champion', 2), row('hero', 'Hero'), row('gone', 'Mystic')],
    prey: [row('champion', 'Champion')],
    world_bosses: [row('champion', 'Champion')],
    bonus_roll: [row('heroic', 'Myth'), row('mythic', 'Myth', 3, true)],
  },
};
const context = (pools: Record<string, number>): GameContext => ({ schema_version: 1, pools });
const kinds = (sources: DropSource[]) => sources.map((source) => source.kind);
const worldBosses: Instance = {
  id: 1312,
  name: 'World Bosses',
  type: 'raid',
  encounters: [{ id: 1, name: 'Boss' }],
};
const crafted = { pair: null, single: null, embellishmentId: null };
const item = (id: number, extra: Partial<DropItem> = {}): DropItem => ({
  item_id: id,
  name: `Item ${id}`,
  icon: '',
  quality: 4,
  ilevel: 298,
  encounter: '',
  ...extra,
});

describe('buildDropSources', () => {
  it('lists what the live and test realm data have for their active season', () => {
    const live = context({
      delves: -98,
      prey: -99,
      crafted_epic: -88,
      crafted_rare: -89,
      crafted_pvp: -90,
      pvp_conquest: -95,
      pvp_honor: -94,
      pvp_world: -96,
      bonus_roll: -101,
    });
    const sources = buildDropSources(feeds.live.instances, [worldBosses], live, season, tracks);
    expect(kinds(sources)).toEqual([
      'delves',
      'prey',
      'crafted',
      'pvp',
      'world_bosses',
      'bonus_roll',
    ]);
    expect(sources[3].instances).toHaveLength(3);
    expect(sources[0].choices.map((choice) => choice.key)).toEqual(['champion', 'hero']);

    const xptr = context({ delves: -105, prey: -106, pvp_conquest: -108, pvp_honor: -107 });
    const next = buildDropSources(feeds.xptr.instances, [], xptr, season, tracks);
    expect(kinds(next)).toEqual(['delves', 'prey', 'pvp']);
    expect(next[2].instances.map((pool) => pool.id)).toEqual([-108, -107]);
  });

  it('handles a season it has never seen without a code change', () => {
    const pool = (id: number, type: string, encounters = [{ id, name: 'Loot' }]): Instance => ({
      id,
      name: type,
      type,
      encounters,
    });
    const instances = [
      pool(-801, 'delve-zzz9'),
      pool(-804, 'pvp-honor', []),
      pool(-807, 'moon-fishing-zzz9'),
    ];
    const pools = context({ delves: -801, pvp_honor: -804, moon_fishing: -807, prey: -999 });
    expect(kinds(buildDropSources(instances, [], pools, season, tracks))).toEqual(['delves']);
  });

  it('shows nothing when data or reward rules are missing or malformed', () => {
    const { instances } = feeds.live;
    const pools = context({ delves: -98 });
    expect(buildDropSources([], [], null, null, {})).toEqual([]);
    expect(buildDropSources(instances, [], pools, season, {})).toEqual([]);
    const broken = { ...season, source_tracks: { delves: 'x' } } as unknown as SeasonConfigResponse;
    expect(buildDropSources(instances, [], pools, broken, tracks)).toEqual([]);
  });
});

const source = (kind: DropSource['kind'], ids = [-1000], choices = season.source_tracks?.[kind]) =>
  ({
    kind,
    choices: choices ?? [],
    instances: ids.map((id) => ({ id, name: `Pool ${id}`, type: kind, encounters: [] })),
    cat: { key: kind, label: kind, poolInstanceId: 0, defaultDifficulty: '', difficulties: [] },
  }) as DropSource;

describe('saved selections', () => {
  const raids: Instance[] = [{ id: 7, name: 'Raid', type: 'raid', encounters: [] }];
  const sources = [source('delves', [-98]), source('crafted', [-88, -89])];

  it('falls back to the first category when the saved one is gone', () => {
    expect(repairSelection('prey', '-99', raids, sources, sources)).toEqual({
      category: 'raids',
      selectedId: '',
    });
    expect(repairSelection('prey', '-99', [], sources, sources)).toEqual({
      category: 'delves',
      selectedId: '-98',
    });
  });

  it('replaces pools of an older season and keeps valid ones', () => {
    expect(repairSelection('delves', '-92', raids, sources, sources)).toEqual({
      category: 'delves',
      selectedId: '-98',
    });
    expect(repairSelection('raids', 'ids:7,1312', raids, sources, sources)).toEqual({
      category: 'raids',
      selectedId: '7',
    });
    expect(repairSelection('crafted', 'ids:-89,-88', raids, sources, sources)).toBeNull();
    expect(repairSelection('', '', raids, sources, sources)).toBeNull();
  });

  it('opens Crafted on its first pool and other sources on all pools', () => {
    expect(defaultSourceSelection(sources[1])).toBe('-88');
    expect(defaultSourceSelection(source('pvp', [-95, -94]))).toBe('ids:-95,-94');
  });

  it('ignores a saved reward that no longer exists', () => {
    const bonus = source('bonus_roll');
    expect(pickSourceChoice(bonus, 'mythic')?.key).toBe('mythic');
    expect(pickSourceChoice(bonus, 'old-season')?.key).toBe('heroic');
    expect(pickSourceChoice(source('pvp'))).toBeNull();
  });
});

describe('prepareSourceDrops', () => {
  const base = { choice: null, upgradeTracks: tracks, crafted, craftedLevel: null };

  it('gives track loot its rank and labels the source', () => {
    const delves = source('delves', [-98]);
    const { drops } = prepareSourceDrops({ Head: [item(1, { instance_id: -98 })] }, delves, 'x', {
      ...base,
      choice: delves.choices[0],
    });
    expect(drops?.Head[0]).toMatchObject({
      source_type: 'delve',
      instance_name: 'Pool -98',
      encounter: 'delves',
      dungeon_info: { x: { ilvl: 102, bonus_id: 1002, track: 'Champion', level: 2 } },
    });
  });

  it('keeps the real boss of a bonus roll and leaves dungeons out of raid rewards', () => {
    const bonus = source('bonus_roll');
    const fixed = { ilvl: 999, bonus_id: 5, quality: 4, fixed: true };
    const input = {
      Head: [
        item(1, { source_type: 'raid', instance_name: 'Raid', encounter: 'Boss' }),
        item(2, { source_type: 'raid', difficulty_info: { mythic: fixed } }),
        item(3, { source_type: 'dungeon' }),
      ],
    };
    const mythic = prepareSourceDrops(input, bonus, 'k', { ...base, choice: bonus.choices[1] });
    expect(mythic.drops?.Head.map((entry) => entry.dungeon_info?.k.ilvl)).toEqual([303, 999]);
    expect(mythic.drops?.Head[0]).toMatchObject({
      source_type: 'bonus-roll',
      instance_name: 'Raid',
      encounter: 'Boss',
    });
    expect(mythic.leftOut.raidOnly).toBe(1);
    const heroic = prepareSourceDrops(input, bonus, 'k', { ...base, choice: bonus.choices[0] });
    expect(heroic.drops?.Head.map((entry) => entry.dungeon_info?.k.ilvl)).toEqual([301, 301, 301]);
  });

  it('uses the published item level for PvP and skips vendor tokens', () => {
    const { drops, leftOut } = prepareSourceDrops(
      { Head: [item(1), item(2, { ilevel: 1 })] },
      source('pvp'),
      'pvp',
      base
    );
    expect(drops?.Head).toHaveLength(1);
    expect(drops?.Head[0].dungeon_info?.pvp).toEqual({ ilvl: 298, bonus_id: 0, quality: 4 });
    expect(leftOut.noItemLevel).toBe(1);
  });

  it('never keeps a crafted item without its stats', () => {
    const input = {
      Head: [
        item(1, {
          stats: [{ id: 24 }, { id: 25 }],
          crafted_levels: [250, 331],
          can_catalyst: true,
        }),
        item(2, { stats: [{ id: 32 }, { id: 36 }], crafted_levels: [250] }),
        item(3, { crafted_levels: [331] }),
      ],
    };
    expect(getCraftedLevels(input)).toEqual([331, 250]);
    const none = prepareSourceDrops(input, source('crafted'), 'c', { ...base, craftedLevel: 331 });
    expect(none.drops?.Head.map((entry) => entry.item_id)).toEqual([2]);
    expect(none.leftOut).toMatchObject({ needsStats: 1, unknownStats: 1 });

    const pair = { token: 'haste/mastery', label: 'Haste / Mastery', bonus_ids: [88] };
    const chosen = prepareSourceDrops(input, source('crafted'), 'c', {
      ...base,
      craftedLevel: 331,
      crafted: { ...crafted, pair },
    });
    expect(chosen.drops?.Head[0]).toMatchObject({
      simc_string: ',id=1,bonus_id=88,crafted_stats=36/49',
      can_catalyst: false,
      source_type: 'profession',
      dungeon_info: { c: { ilvl: 331 } },
    });
    expect(chosen.drops?.Head[1].dungeon_info?.c.ilvl).toBe(250);
  });

  it('names crafted items by profession, so results do not list one name many times', () => {
    const input = {
      Head: ['Tailoring', 'Blacksmithing'].map((encounter, index) =>
        item(index + 1, { crafted_levels: [331], encounter, instance_id: -33 - index })
      ),
    };
    const pair = { token: 'haste/mastery', label: 'Haste / Mastery', bonus_ids: [88] };
    for (const entry of input.Head) entry.stats = [{ id: 24 }, { id: 25 }];
    const { drops } = prepareSourceDrops(input, source('crafted'), 'c', {
      ...base,
      craftedLevel: 331,
      crafted: { ...crafted, pair },
    });
    expect(drops?.Head.map((entry) => entry.instance_name)).toEqual(['Tailoring', 'Blacksmithing']);
  });
});

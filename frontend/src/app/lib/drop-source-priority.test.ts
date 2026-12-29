import { describe, expect, it } from 'vitest';
import type { ResultItem, TopGearResult } from './types';
import { parseCatalystOrigins, type DropPoolItem } from './drop-pool';
import {
  buildDropSourcePriorities,
  filterResultsByDropSource,
  sortDropSources,
} from './drop-source-priority';

function item(overrides: Partial<ResultItem>): ResultItem {
  return {
    item_id: 1,
    name: 'Item',
    slot: 'head',
    is_kept: false,
    source_type: 'raid',
    instance_name: 'Test Raid',
    encounter: 'Boss One',
    ...overrides,
  } as ResultItem;
}

function result(delta: number, items: ResultItem[]): TopGearResult {
  return { name: `Result ${delta}`, dps: 1000 + delta, delta, items };
}

describe('buildDropSourcePriorities', () => {
  it('counts only gains beyond the margin of error', () => {
    const results = [
      result(2, [item({ item_id: 101 })]),
      result(500, [item({ item_id: 102, encounter: 'Boss Two' })]),
    ];
    const counts = buildDropSourcePriorities(results, [], 10).map((source) => [
      source.name,
      source.upgradeCount,
    ]);
    expect(counts).toEqual([
      ['Boss Two', 1],
      ['Boss One', 0],
    ]);
  });

  it('lists trash drops after the bosses', () => {
    const results = [
      result(900, [item({ item_id: 101, encounter: 'Trash Drop' })]),
      result(100, [item({ item_id: 102 })]),
    ];
    expect(buildDropSourcePriorities(results).map((source) => source.name)).toEqual([
      'Boss One',
      'Trash Drop',
    ]);
  });

  it('groups raid bosses and dungeons, deduplicates items, and ignores equipped rows', () => {
    const priorities = buildDropSourcePriorities([
      result(500, [item({ item_id: 101, name: 'Raid Helm' })]),
      result(400, [
        item({ item_id: 101, name: 'Raid Helm' }),
        item({ item_id: 102, name: 'Raid Ring' }),
      ]),
      result(250, [
        item({
          item_id: 201,
          name: 'Dungeon Cloak',
          source_type: 'dungeon',
          instance_name: 'Test Dungeon',
          encounter: 'Dungeon Boss',
        }),
      ]),
      result(-10, [
        item({
          item_id: 202,
          name: 'Dungeon Boots',
          source_type: 'dungeon',
          instance_name: 'Test Dungeon',
          encounter: 'Dungeon Boss',
        }),
      ]),
      result(900, [item({ item_id: 999, is_kept: true })]),
      result(900, [item({ item_id: 0, name: 'Invalid' })]),
    ]);

    expect(priorities).toEqual([
      {
        key: 'raid:boss one',
        kind: 'raid',
        kindLabel: 'Raid boss',
        mode: 'random',
        name: 'Boss One',
        itemCount: 2,
        notSimmedCount: 0,
        upgradeCount: 2,
        expectedGain: 450,
        upgradeChance: 1,
        poolKnown: false,
        bestDelta: 500,
        bestItemName: 'Raid Helm',
      },
      {
        key: 'dungeon:test dungeon',
        kind: 'dungeon',
        kindLabel: 'Dungeon',
        mode: 'random',
        name: 'Test Dungeon',
        itemCount: 2,
        notSimmedCount: 0,
        upgradeCount: 1,
        expectedGain: 125,
        upgradeChance: 0.5,
        poolKnown: false,
        bestDelta: 250,
        bestItemName: 'Dungeon Cloak',
      },
    ]);
  });

  it('uses the catalog to classify sources when result metadata lacks a source type', () => {
    const priorities = buildDropSourcePriorities(
      [
        result(300, [
          item({
            item_id: 301,
            source_type: '',
            instance_id: 77,
            instance_name: 'Catalog Raid',
            encounter: 'Catalog Boss',
            encounter_id: 7701,
          }),
        ]),
      ],
      [
        {
          id: 77,
          name: 'Catalog Raid',
          type: 'raid',
          encounters: [],
        },
      ]
    );

    expect(priorities[0]).toMatchObject({
      kind: 'raid',
      name: 'Catalog Boss',
      itemCount: 1,
      upgradeCount: 1,
    });
  });

  it('filters ranking rows to the selected boss or dungeon', () => {
    const raidResult = result(500, [item({ item_id: 101, name: 'Raid Helm' })]);
    const dungeonResult = result(400, [
      item({
        item_id: 201,
        name: 'Dungeon Cloak',
        source_type: 'dungeon',
        instance_name: 'Test Dungeon',
        encounter: 'Dungeon Boss',
      }),
    ]);
    const mixedResult = result(300, [
      item({ item_id: 102, name: 'Raid Ring' }),
      item({
        item_id: 202,
        name: 'Dungeon Boots',
        source_type: 'dungeon',
        instance_name: 'Test Dungeon',
        encounter: 'Dungeon Boss',
      }),
    ]);
    const results = [raidResult, dungeonResult, mixedResult];

    expect(filterResultsByDropSource(results, 'raid:boss one')).toEqual([raidResult, mixedResult]);
    expect(filterResultsByDropSource(results, 'dungeon:test dungeon')).toEqual([
      dungeonResult,
      mixedResult,
    ]);
  });
});

function poolItem(itemId: number, overrides: Partial<DropPoolItem> = {}): DropPoolItem {
  return {
    item_id: itemId,
    ilevels: [],
    source_type: 'raid',
    encounter: 'Boss One',
    encounter_id: 0,
    instance_name: 'Test Raid',
    instance_id: 0,
    ...overrides,
  };
}

const bossDrops = (encounter: string, firstId: number, deltas: number[]) =>
  deltas.map((delta, index) => result(delta, [item({ item_id: firstId + index, encounter })]));

describe('expected gain and upgrade chance', () => {
  // A: (1000 + 0 + 0 + 0) / 4 = 250, 1 of 4. B: (250 * 4) / 4 = 250, 4 of 4.
  const bossA = bossDrops('Boss A', 100, [1000, -50, -200, -300]);
  const bossB = bossDrops('Boss B', 200, [250, 250, 250, 250]);

  it('ranks four sure upgrades above one big one with the same average', () => {
    const sources = buildDropSourcePriorities([...bossA, ...bossB]);
    expect(
      sources.map((source) => [source.name, source.expectedGain, source.upgradeChance])
    ).toEqual([
      ['Boss B', 250, 1],
      ['Boss A', 250, 0.25],
    ]);
  });

  it('can sort by the best drop or the upgrade chance instead', () => {
    const sources = buildDropSourcePriorities([
      ...bossA,
      ...bossB,
      ...bossDrops('Boss C', 300, [600]),
    ]);
    const names = (sort: 'expected' | 'best' | 'chance') =>
      sortDropSources(sources, sort).map((source) => source.name);
    expect(names('expected')).toEqual(['Boss C', 'Boss B', 'Boss A']);
    expect(names('best')).toEqual(['Boss A', 'Boss C', 'Boss B']);
    expect(names('chance')).toEqual(['Boss C', 'Boss B', 'Boss A']);
  });

  it('counts an item once, with its best slot and upgrade level', () => {
    const [source] = buildDropSourcePriorities([
      result(100, [item({ item_id: 1, slot: 'finger1', ilevel: 700 })]),
      result(300, [item({ item_id: 1, slot: 'finger2', ilevel: 700 })]),
      result(400, [item({ item_id: 1, slot: 'finger2', ilevel: 710 })]),
      result(-20, [item({ item_id: 2, slot: 'head' })]),
    ]);
    // (400 + 0) / 2
    expect(source).toMatchObject({ itemCount: 2, upgradeCount: 1, expectedGain: 200 });
  });

  it('counts candidates that dropped out early as 0 when they are worse or too uncertain', () => {
    const early = result(80, [item({ item_id: 3 })]);
    early.dps_error = 100;
    const [source] = buildDropSourcePriorities(
      [result(300, [item({ item_id: 1 })]), result(-500, [item({ item_id: 2 })]), early],
      [],
      10
    );
    // (300 + 0 + 0) / 3
    expect(source).toMatchObject({ itemCount: 3, upgradeCount: 1, expectedGain: 100 });
  });
});

describe('items that were not simmed', () => {
  it('counts items from the drop pool without a result as 0', () => {
    const [source] = buildDropSourcePriorities(
      [result(400, [item({ item_id: 1 })])],
      [],
      undefined,
      { pool: [1, 2, 3, 4].map((id) => poolItem(id)) }
    );
    expect(source).toMatchObject({
      itemCount: 4,
      notSimmedCount: 3,
      expectedGain: 100,
      upgradeChance: 0.25,
      poolKnown: true,
    });
  });

  it('does not trust results of items SimC did not know', () => {
    const [source] = buildDropSourcePriorities(
      [result(900, [item({ item_id: 1 })]), result(200, [item({ item_id: 2 })])],
      [],
      undefined,
      { skippedItemIds: [1] }
    );
    expect(source).toMatchObject({
      itemCount: 2,
      notSimmedCount: 1,
      expectedGain: 100,
      bestDelta: 200,
      poolKnown: false,
    });
  });

  it('leaves out a source of which nothing was simmed', () => {
    const sources = buildDropSourcePriorities(
      [result(400, [item({ item_id: 1 })])],
      [],
      undefined,
      { pool: [poolItem(1), poolItem(2, { encounter: 'Boss Two' })] }
    );
    expect(sources.map((source) => source.name)).toEqual(['Boss One']);
  });

  it('gives an item that two bosses share to both, but only at the same item level', () => {
    const results = [result(400, [item({ item_id: 1, ilevel: 700 })])];
    const context = {
      pool: [
        poolItem(1, { ilevels: [700] }),
        poolItem(1, { encounter: 'Boss Two', ilevels: [700] }),
        poolItem(1, { encounter: 'Boss Three', ilevels: [710] }),
      ],
    };
    const sources = buildDropSourcePriorities(results, [], undefined, context);
    expect(sources.map((source) => [source.name, source.expectedGain])).toEqual([
      ['Boss One', 400],
      ['Boss Two', 400],
    ]);
    expect(filterResultsByDropSource(results, 'raid:boss two', [], context)).toEqual(results);
  });
});

describe('Catalyst pieces and tier tokens', () => {
  const raw = result(100, [item({ item_id: 1 })]);
  const catalyst: TopGearResult = {
    ...result(500, [item({ item_id: 90 })]),
    profileset_name: 'Combo 3',
  };
  const other = result(-5, [item({ item_id: 2 })]);

  it('belong to the drop they are made from when the pool is known', () => {
    const token = result(300, [item({ item_id: 91, drop_item_id: 3 })]);
    const [source] = buildDropSourcePriorities([raw, catalyst, other, token], [], undefined, {
      pool: [poolItem(1, { catalyst_item_id: 90 }), poolItem(2), poolItem(3)],
    });
    // (500 + 0 + 300) / 3
    expect(source).toMatchObject({ itemCount: 3, notSimmedCount: 0, upgradeCount: 2 });
    expect(source.expectedGain).toBeCloseTo(800 / 3);
  });

  it('do not share a result when made from different items', () => {
    const weaker: TopGearResult = {
      ...result(200, [item({ item_id: 90, encounter: 'Boss Two' })]),
      profileset_name: 'Combo 4',
    };
    const catalystOrigins = parseCatalystOrigins(
      'profileset."Combo 3"+=head=,id=90,redirected_base_stats=1\nprofileset."Combo 4"+=head=,id=90,redirected_base_stats=2'
    );
    const sources = buildDropSourcePriorities([catalyst, weaker], [], undefined, {
      catalystOrigins,
      pool: [
        poolItem(1, { catalyst_item_id: 90 }),
        poolItem(2, { catalyst_item_id: 90, encounter: 'Boss Two' }),
      ],
    });
    expect(sources.map((source) => source.expectedGain)).toEqual([500, 200]);
  });

  it('are linked through the SimC input in results without a pool', () => {
    const catalystOrigins = parseCatalystOrigins(
      'profileset."Combo 2"+=head=,id=1\nprofileset."Combo 3"+=head=,id=90,redirected_base_stats=1'
    );
    const [source] = buildDropSourcePriorities([raw, catalyst, other], [], undefined, {
      catalystOrigins,
    });
    expect(source).toMatchObject({ itemCount: 2, expectedGain: 250, bestDelta: 500 });
  });
});

describe('other kinds of sources', () => {
  const from = (delta: number, itemId: number, overrides: Partial<ResultItem>) =>
    result(delta, [item({ item_id: itemId, encounter: '', ...overrides })]);

  it('shows no average or chance when the player picks the item', () => {
    const [source] = buildDropSourcePriorities([
      from(700, 1, { source_type: 'pvp-conquest', instance_name: 'PVP Season 2 (Conquest)' }),
      from(300, 2, { source_type: 'pvp-conquest', instance_name: 'PVP Season 2 (Conquest)' }),
    ]);
    expect(source).toMatchObject({
      kind: 'pvp',
      mode: 'chosen',
      expectedGain: null,
      upgradeChance: null,
      bestDelta: 700,
    });
  });

  it('groups an unknown kind under its own name', () => {
    const sources = buildDropSourcePriorities([
      from(100, 1, { source_type: 'new-thing-mid9', instance_name: 'New Thing' }),
      from(50, 2, { source_type: 'nameless-thing', instance_name: '' }),
    ]);
    expect(sources).toMatchObject([
      { name: 'New Thing', kindLabel: 'Other source', mode: 'unknown', expectedGain: null },
      { name: 'nameless thing', kindLabel: 'Other source' },
    ]);
  });

  it('ignores items without any source', () => {
    expect(
      buildDropSourcePriorities([from(100, 1, { source_type: '', instance_name: '' })])
    ).toEqual([]);
  });

  it('puts chosen items after random upgrades and before sources without one', () => {
    const sources = buildDropSourcePriorities([
      from(-10, 1, { source_type: 'delve-mid2', instance_name: 'Delves' }),
      from(900, 2, { source_type: 'professionMidnightEpic', instance_name: 'Crafting' }),
      from(50, 3, { source_type: 'prey-mid2', instance_name: 'Prey' }),
      from(999, 4, { encounter: 'Trash Drop' }),
    ]);
    expect(sources.map((source) => source.name)).toEqual([
      'Prey',
      'Crafting',
      'Delves',
      'Trash Drop',
    ]);
  });

  it('groups bonus rolls per boss or dungeon', () => {
    const instances = [
      { id: 7, name: 'Raid', type: 'raid', encounters: [] },
      { id: 8, name: 'Dungeon', type: 'dungeon', encounters: [] },
    ];
    const roll = { source_type: 'bonus-roll' };
    const sources = buildDropSourcePriorities(
      [
        from(400, 1, { ...roll, instance_id: 7, instance_name: 'Raid', encounter: 'Boss X' }),
        from(300, 2, { ...roll, instance_id: 7, instance_name: 'Raid', encounter: 'Boss Y' }),
        from(200, 3, { ...roll, instance_id: 8, instance_name: 'Dungeon', encounter: 'End' }),
        from(100, 4, { ...roll, instance_id: 8, instance_name: 'Dungeon', encounter: 'Start' }),
      ],
      instances
    );
    expect(sources.map((source) => [source.name, source.kindLabel, source.expectedGain])).toEqual([
      ['Boss X', 'Bonus roll, raid boss', 400],
      ['Boss Y', 'Bonus roll, raid boss', 300],
      ['Dungeon', 'Bonus roll, dungeon', 150],
    ]);
  });

  it('tells world bosses from raid bosses', () => {
    const [source] = buildDropSourcePriorities([
      from(100, 1, { encounter: 'Big One', instance_name: 'World Bosses' }),
    ]);
    expect(source).toMatchObject({ name: 'Big One', kindLabel: 'World boss', expectedGain: 100 });
  });
});

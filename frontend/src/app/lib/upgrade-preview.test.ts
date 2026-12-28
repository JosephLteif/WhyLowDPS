import { describe, expect, it } from 'vitest';
import { formatUpgradePreviewLabel } from './upgrade-preview';

describe('formatUpgradePreviewLabel', () => {
  it('keeps the equipped tier before the selected tier', () => {
    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: 'Champion 2/6',
        equippedUpgradeLabel: 'Adventurer 6/6',
      })
    ).toBe('Adventurer 6/6 -> Champion 2/6');
  });

  it('keeps inferred same-track levels in equipped-to-selected order', () => {
    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: 'Hero 3/6',
        equippedIlevel: 295,
        itemIlevel: 302,
      })
    ).toBe('Hero 1/6 -> Hero 3/6');
  });

  it('corrects a reversed same-track label using item levels', () => {
    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: 'Champion 6/6 -> Champion 3/6',
        equippedUpgradeLabel: 'Champion 3/6',
        equippedIlevel: 298,
        itemIlevel: 308,
      })
    ).toBe('Champion 3/6 -> Champion 6/6');

    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: 'Hero 6/6 -> Hero 3/6',
        equippedIlevel: 311,
        itemIlevel: 321,
      })
    ).toBe('Hero 3/6 -> Hero 6/6');
  });

  it('shows nothing for an item that is not on an upgrade track', () => {
    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: '',
        equippedUpgradeLabel: 'Hero 6/6',
        equippedTierLevelLabel: 'Hero 6/6',
        itemIlevel: 344,
        equippedIlevel: 321,
      })
    ).toBe('');
  });

  it('does not count item levels from a seasonal boost as upgrade steps', () => {
    const boosted = { upgradeLabel: 'Myth 6/6', itemIlevel: 341, boostIlevelDelta: 7 };
    expect(formatUpgradePreviewLabel({ ...boosted, equippedIlevel: 334 })).toBe('Myth 6/6');
    expect(formatUpgradePreviewLabel({ ...boosted, equippedIlevel: 327 })).toBe(
      'Myth 4/6 -> Myth 6/6'
    );
  });

  it('does not invent an upgrade step for an item below the equipped item level', () => {
    expect(
      formatUpgradePreviewLabel({
        upgradeLabel: 'Myth 6/6',
        itemIlevel: 334,
        equippedIlevel: 341,
      })
    ).toBe('Myth 6/6');
  });
});

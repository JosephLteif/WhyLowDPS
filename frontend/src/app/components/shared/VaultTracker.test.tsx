import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  countVaultSlots,
  describeNextVaultStep,
  VaultSlotTiles,
  type VaultTrackerData,
} from './VaultTracker';

function tracker(bosses: number, dungeons: number): VaultTrackerData {
  const slots = (thresholds: number[], count: number, rewardIlvl: number) =>
    thresholds.map((threshold, index) => ({
      slot: index + 1,
      threshold,
      unlocked: count >= threshold,
      remaining: Math.max(0, threshold - count),
      progress: Math.min(1, count / threshold),
      rewardIlvl: count >= threshold ? rewardIlvl : null,
    }));
  return {
    vaultActivity: {
      mplusRuns: dungeons,
      raidKills: bosses,
      mythicRuns: [],
      raidBosses: [],
      raidBossesForDisplay: [],
    },
    raidSlots: slots([2, 4, 6], bosses, 311),
    mythicSlots: slots([1, 4, 8], dungeons, 318),
    raidBossesThisWeek: bosses,
    mythicRunsForVault: dungeons,
  };
}

describe('vault progress', () => {
  it('names the quickest way to open a slot', () => {
    expect(describeNextVaultStep(tracker(0, 0))).toBe('Finish 1 dungeon to open your first slot.');
    expect(describeNextVaultStep(tracker(3, 1))).toBe('Kill 1 more boss to open your next slot.');
    expect(describeNextVaultStep(tracker(4, 5))).toBe('Kill 2 more bosses to open your next slot.');
    expect(describeNextVaultStep(tracker(6, 8))).toBe('Every slot is open.');
  });

  it('counts open slots across raids and dungeons', () => {
    expect(countVaultSlots(tracker(4, 5))).toEqual({ open: 4, total: 6 });
  });

  it('shows what each slot still needs', () => {
    render(<VaultSlotTiles kind="raid" data={tracker(2, 0)} />);

    expect(screen.getByText('2 bosses this week')).toBeInTheDocument();
    expect(screen.getByText('311 item level')).toBeInTheDocument();
    expect(screen.getByText('2 of 4')).toBeInTheDocument();
    expect(screen.getByText('2 more bosses')).toBeInTheDocument();
    expect(screen.getByText('4 more bosses')).toBeInTheDocument();
  });
});

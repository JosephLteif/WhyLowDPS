'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { RAID_VAULT_THRESHOLDS } from '../../lib/game-rules';
import type { MythicPlusPayload, RaidEncountersPayload } from '../../lib/character-domain-types';
import {
  computeMythicVaultProgress,
  getMythicVaultRewardIlvls,
  getRaidInstanceIds,
  getRaidVaultRewardIlvls,
  getRaidVaultSlotRewardIlvl,
  getWeeklyVaultActivity,
  type RaidDifficultyKey,
  type WeeklyVaultActivity,
} from '../../lib/character-panel-utils';
import { API_URL, fetchJson } from '../../lib/api';
import VaultActivityList from './VaultActivityList';

export type VaultTrackerData = {
  vaultActivity: WeeklyVaultActivity;
  mythicSlots: VaultSlot[];
  raidSlots: VaultSlot[];
  mythicRunsForVault: number;
  raidBossesThisWeek: number;
};

type VaultSlot = {
  slot: number;
  threshold: number;
  unlocked: boolean;
  remaining: number;
  progress: number;
  rewardIlvl: number | null;
};

export function useVaultTrackerData({
  mythicPlus,
  raidEncounters,
  region,
  periods,
  activeRaidInstanceIds,
}: {
  mythicPlus?: MythicPlusPayload;
  raidEncounters: RaidEncountersPayload;
  region?: string;
  periods?: Array<Record<string, unknown>>;
  activeRaidInstanceIds?: number[];
}): VaultTrackerData {
  const raidDropInstanceIds = useMemo(
    () => getRaidInstanceIds(raidEncounters, activeRaidInstanceIds),
    [activeRaidInstanceIds, raidEncounters]
  );
  const [raidRewardIlvls, setRaidRewardIlvls] = useState<Record<RaidDifficultyKey, number>>(
    {} as Record<RaidDifficultyKey, number>
  );
  const [mythicRewardIlvls, setMythicRewardIlvls] = useState<Record<number, number>>({});
  const [vaultUpgradeTracks, setVaultUpgradeTracks] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchJson<unknown>(`${API_URL}/api/season-config`),
      fetchJson<unknown>(`${API_URL}/api/upgrade-tracks`),
    ])
      .then(([seasonConfig, upgradeTracks]) => {
        if (!cancelled) {
          setVaultUpgradeTracks(upgradeTracks);
          setMythicRewardIlvls(getMythicVaultRewardIlvls(seasonConfig, upgradeTracks));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVaultUpgradeTracks(null);
          setMythicRewardIlvls({});
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (raidDropInstanceIds.length === 0) {
      setRaidRewardIlvls({} as Record<RaidDifficultyKey, number>);
      return () => {
        cancelled = true;
      };
    }

    fetchJson<unknown>(`${API_URL}/api/instances/drops?ids=${raidDropInstanceIds.join(',')}`)
      .then((response) => {
        if (!cancelled) setRaidRewardIlvls(getRaidVaultRewardIlvls(response, vaultUpgradeTracks));
      })
      .catch(() => {
        if (!cancelled) setRaidRewardIlvls({} as Record<RaidDifficultyKey, number>);
      });

    return () => {
      cancelled = true;
    };
  }, [raidDropInstanceIds, vaultUpgradeTracks]);

  const vaultActivity = useMemo(
    () =>
      getWeeklyVaultActivity(
        mythicPlus ?? {},
        raidEncounters,
        region,
        periods,
        activeRaidInstanceIds
      ),
    [activeRaidInstanceIds, mythicPlus, periods, raidEncounters, region]
  );
  const mythicVaultProgress = useMemo(
    () => computeMythicVaultProgress(mythicPlus ?? {}, region, periods, mythicRewardIlvls),
    [mythicPlus, mythicRewardIlvls, periods, region]
  );
  const raidBossesThisWeek = vaultActivity.raidKills;
  const raidSlots = useMemo(
    () =>
      RAID_VAULT_THRESHOLDS.map((threshold, index) => ({
        slot: index + 1,
        threshold,
        unlocked: raidBossesThisWeek >= threshold,
        remaining: Math.max(0, threshold - raidBossesThisWeek),
        progress: Math.min(1, raidBossesThisWeek / threshold),
        rewardIlvl: getRaidVaultSlotRewardIlvl(
          vaultActivity.raidBosses,
          threshold,
          raidRewardIlvls
        ),
      })),
    [raidBossesThisWeek, raidRewardIlvls, vaultActivity.raidBosses]
  );

  return {
    vaultActivity,
    mythicRunsForVault: mythicVaultProgress.runsForVault,
    raidBossesThisWeek,
    mythicSlots: mythicVaultProgress.slots,
    raidSlots,
  };
}

type VaultKind = 'mythic' | 'raid';

const VAULT_UNIT: Record<VaultKind, [one: string, many: string]> = {
  mythic: ['dungeon', 'dungeons'],
  raid: ['boss', 'bosses'],
};

function countLabel(kind: VaultKind, count: number): string {
  return `${count} ${VAULT_UNIT[kind][count === 1 ? 0 : 1]}`;
}

function remainingLabel(kind: VaultKind, slot: VaultSlot): string {
  return `${slot.remaining} more ${VAULT_UNIT[kind][slot.remaining === 1 ? 0 : 1]}`;
}

function slotsFor(kind: VaultKind, data: VaultTrackerData): VaultSlot[] {
  return kind === 'mythic' ? data.mythicSlots : data.raidSlots;
}

export function countVaultSlots(data: VaultTrackerData): { open: number; total: number } {
  const slots = [...data.raidSlots, ...data.mythicSlots];
  return { open: slots.filter((slot) => slot.unlocked).length, total: slots.length };
}

/** The least work that opens another slot. Dungeons win a tie. */
export function describeNextVaultStep(
  data: VaultTrackerData,
  kinds: VaultKind[] = ['mythic', 'raid']
): string {
  const next = kinds
    .flatMap((kind) => {
      const slot = slotsFor(kind, data).find((entry) => !entry.unlocked);
      return slot ? [{ kind, slot }] : [];
    })
    .sort((a, b) => a.slot.remaining - b.slot.remaining)[0];
  if (!next) return 'Every slot is open.';

  const anyOpen = kinds.some((kind) => slotsFor(kind, data).some((slot) => slot.unlocked));
  const verb = next.kind === 'mythic' ? 'Finish' : 'Kill';
  const amount = anyOpen
    ? remainingLabel(next.kind, next.slot)
    : countLabel(next.kind, next.slot.remaining);
  return `${verb} ${amount} to open your ${anyOpen ? 'next' : 'first'} slot.`;
}

function SlotActivity({
  kind,
  data,
  slot,
  align,
  className,
  children,
}: {
  kind: VaultKind;
  data: VaultTrackerData;
  slot: VaultSlot;
  align?: 'center' | 'end';
  className?: string;
  children: ReactNode;
}) {
  return kind === 'mythic' ? (
    <VaultActivityList
      kind="mythic"
      label={`Mythic+ Slot ${slot.slot}`}
      items={data.vaultActivity.mythicRuns}
      maxItems={slot.threshold}
      align={align}
      className={className}
    >
      {children}
    </VaultActivityList>
  ) : (
    <VaultActivityList
      kind="raid"
      label={`Raid Slot ${slot.slot}`}
      items={data.vaultActivity.raidBosses}
      displayItems={data.vaultActivity.raidBossesForDisplay}
      align={align}
      className={className}
    >
      {children}
    </VaultActivityList>
  );
}

function OpenLabel() {
  return (
    <span className="inline-flex items-center gap-1 text-emerald-300">
      <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
      Open
    </span>
  );
}

/** One row of the Great Vault: a name with three equal slots. */
export function VaultSlotTiles({ kind, data }: { kind: VaultKind; data: VaultTrackerData }) {
  const slots = slotsFor(kind, data);
  const count = kind === 'mythic' ? data.mythicRunsForVault : data.raidBossesThisWeek;
  const nextSlot = slots.find((slot) => !slot.unlocked)?.slot;

  return (
    <div className="grid items-center gap-3 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
      <div>
        <h3 className="section-title">{kind === 'mythic' ? 'Mythic+' : 'Raid'}</h3>
        <p className="text-sm text-zinc-400">{countLabel(kind, count)} this week</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {slots.map((slot) => (
          <SlotActivity
            key={slot.slot}
            kind={kind}
            data={data}
            slot={slot}
            align={slot.slot === slots.length ? 'end' : 'center'}
            className="h-full"
          >
            <div
              className={`h-full rounded-lg px-4 py-4 sm:px-5 ${slot.unlocked ? 'bg-emerald-500/15' : 'bg-surface-2'}`}
            >
              <div className="flex justify-between gap-2 text-xs text-zinc-300 tabular-nums">
                <span>Slot {slot.slot}</span>
                {slot.unlocked ? (
                  <OpenLabel />
                ) : (
                  <span>
                    {count} of {slot.threshold}
                  </span>
                )}
              </div>
              <p
                className={`mt-1.5 text-lg font-semibold tabular-nums xl:text-xl ${
                  slot.unlocked || slot.slot === nextSlot ? 'text-white' : 'text-zinc-400'
                }`}
              >
                {slot.unlocked
                  ? slot.rewardIlvl
                    ? `${slot.rewardIlvl} item level`
                    : 'Ready to claim'
                  : remainingLabel(kind, slot)}
              </p>
            </div>
          </SlotActivity>
        ))}
      </div>
    </div>
  );
}

/** The same three slots as a short list, for a side column. */
export function VaultSlotList({ kind, data }: { kind: VaultKind; data: VaultTrackerData }) {
  return (
    <div>
      <p className="mb-2 text-sm text-zinc-400">{describeNextVaultStep(data, [kind])}</p>
      {slotsFor(kind, data).map((slot) => (
        <SlotActivity key={slot.slot} kind={kind} data={data} slot={slot} align="end">
          <div className="border-border flex justify-between gap-4 border-t py-2.5 text-sm tabular-nums">
            <span className="text-zinc-300">Slot {slot.slot}</span>
            <span className="font-semibold text-white">
              {slot.unlocked ? (
                <span className="flex items-center gap-3">
                  {slot.rewardIlvl ? <span>{slot.rewardIlvl} item level</span> : null}
                  <OpenLabel />
                </span>
              ) : (
                remainingLabel(kind, slot)
              )}
            </span>
          </div>
        </SlotActivity>
      ))}
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import TalentTree from './TalentTree';
import { type TalentTreeData, useTalentTree } from '../lib/useTalentTree';
import CharacterOverviewCard, { formatRaidTopProgress } from './character/CharacterOverviewCard';
import MythicDungeonBests, {
  runTimeClass,
  runTimeTitle,
  sortByRoomToImprove,
} from './character/MythicDungeonBests';
import CharacterPageTabs, { type CharacterPageTab } from './character/CharacterPageTabs';
import RaidProgressionGrid, { describeNextBosses, type RaidViewMode } from './RaidProgressionGrid';
import GearOverview, { type GearItem as OverviewGearItem } from './GearOverview';
import VaultRewardsGrid, { type VaultRewardItem } from './VaultRewardsGrid';
import PanelSection, { DetailRow } from './shared/PanelSection';
import {
  countVaultSlots,
  describeNextVaultStep,
  useVaultTrackerData,
  VaultSlotList,
  VaultSlotTiles,
  type VaultTrackerData,
} from './shared/VaultTracker';
import { buildCharacterTalentString } from '../lib/character-panel-talent';
import type {
  CharacterPanelEquipment,
  CharacterRunMember,
  CharacterProfilePayload,
  CharacterProfessionsPayload,
  CharacterSpecialization,
  CharacterSpecializationsPayload,
  CharacterStatisticsPayload,
  CharacterTalentLoadout,
  CharacterTalentSelection,
  MythicPlusPayload,
  RaidEncountersPayload,
} from '../lib/character-domain-types';
import {
  getMythicDungeonBests,
  getRaidExpansionOptions,
  getMemberProfileHref,
  getWeeklyResetStartMs,
  isCurrentExpansionPlaceholder,
  mergeMythicPlusDisplay,
  parseVaultRewardsFromSimcInput,
  parseRaidProgressionData,
  summarizeCurrentRaidProgress,
  summarizeMythicPlus,
  type CharacterMythicPlusSummary,
  type CharacterRaidProgression,
} from '../lib/character-panel-utils';
import { parseTalentLoadouts, type TalentLoadoutParsed } from '../lib/types';
import { useMythicDungeonDetails } from '../lib/useMythicDungeonDetails';
import { useGameContext } from '../lib/useGameContext';
import { normalizeLiveCharacterStats, type SnapshotSecondaryStat } from '../lib/stat-snapshot';
import {
  getDungeonData,
  listInstances,
  type DungeonInfo,
  type RaiderIoData,
  type WarcraftLogsData,
} from '../lib/api';
import type { Instance } from '../drop-finder/types';
import {
  RaiderIoAchievements,
  RaiderIoRanks,
  RaiderIoStatus,
  WarcraftLogsRaidCard,
  type CharacterIntegrationState,
} from './character/ExternalIntegrationCards';

function getUpgradeLabel(item: Record<string, any>): string {
  const upgrade = item?.upgrade;
  if (!upgrade) return '';
  if (typeof upgrade === 'string') return upgrade;
  return String(upgrade.display_string || upgrade.displayString || upgrade.name || '').trim();
}

interface CharacterPanelProps {
  region: string;
  profile: CharacterProfilePayload;
  characterClass: string;
  race: string;
  level: number;
  equipment: CharacterPanelEquipment;
  statistics: CharacterStatisticsPayload;
  specializations: CharacterSpecializationsPayload | null;
  professions: CharacterProfessionsPayload;
  mythicPlus: MythicPlusPayload;
  raidEncounters: RaidEncountersPayload;
  dungeons?: unknown;
  characterMediaUrl?: string | null;
  characterBackgroundUrl?: string | null;
  latestSimcInput?: string | null;
  initialTab?: 'profile' | 'raiding' | 'mythic' | 'vault';
  raiderIoIntegration?: CharacterIntegrationState<RaiderIoData> | null;
  warcraftLogsIntegration?: CharacterIntegrationState<WarcraftLogsData> | null;
  onRefreshIntegrations?: () => void;
}

export default function CharacterPanel({
  region,
  profile,
  characterClass,
  equipment,
  statistics,
  specializations,
  professions,
  mythicPlus,
  raidEncounters,
  characterMediaUrl,
  characterBackgroundUrl,
  latestSimcInput,
  initialTab,
  raiderIoIntegration = null,
  warcraftLogsIntegration = null,
  onRefreshIntegrations,
}: CharacterPanelProps) {
  const gameContext = useGameContext();
  const seasonPeriods = gameContext?.active_season?.periods;
  const activeRaidInstanceIds = gameContext?.pool_members?.raids;

  // --- Talent & Spec Logic (Lifted for SimC Generation) ---
  const activeSpec = useMemo(() => {
    if (!specializations?.specializations) return null;
    const list = specializations.specializations;
    const activeId = specializations.active_specialization?.id;
    if (activeId) {
      return (
        list.find((spec: CharacterSpecialization) => spec.specialization?.id === activeId) || null
      );
    }
    return (
      list.find((spec: CharacterSpecialization) =>
        (spec.loadouts || []).some((loadout: CharacterTalentLoadout) => loadout.is_active)
      ) || null
    );
  }, [specializations]);

  const activeLoadout = useMemo(() => {
    if (!activeSpec?.loadouts) return null;
    return activeSpec.loadouts.find((loadout: CharacterTalentLoadout) => loadout.is_active) || null;
  }, [activeSpec]);

  const specId = activeSpec?.specialization?.id ?? null;
  const tree = useTalentTree(specId);

  const talentString = useMemo(() => {
    return buildCharacterTalentString({
      tree,
      specId,
      activeLoadout,
      activeSpec,
    });
  }, [activeLoadout, tree, specId, activeSpec]);
  // --- End Talent & SimC Logic ---

  const profileGear = useMemo(() => {
    const normalized: Record<string, OverviewGearItem> = {};
    for (const it of equipment.equipped_items || []) {
      const rawSlot = String(it.slot?.type || '').toUpperCase();
      if (!rawSlot) continue;
      const slot = rawSlot.toLowerCase().replace(/_([12])$/i, '$1');
      normalized[slot] = {
        slot,
        item_id: Number(it.item?.id || 0),
        ilevel: Number(it.level?.value || 0),
        name: it.name || '',
        upgrade: getUpgradeLabel(it),
        bonus_ids: Array.isArray(it.bonus_list) ? it.bonus_list : [],
        enchant_id: Number(it.enchantments?.[0]?.enchantment_id || 0) || undefined,
        gem_ids: Array.isArray(it.sockets)
          ? it.sockets.map((socket) => Number(socket?.item?.id || 0)).filter((id) => id > 0)
          : undefined,
        gem_id: Number(it.sockets?.[0]?.item?.id || 0) || undefined,
      };
    }
    return normalized;
  }, [equipment]);
  const [pageTab, setPageTab] = useState<CharacterPageTab>(initialTab || 'profile');
  const vaultTrackerData = useVaultTrackerData({
    mythicPlus,
    raidEncounters,
    region,
    periods: seasonPeriods,
    activeRaidInstanceIds,
  });
  const vaultSlots = countVaultSlots(vaultTrackerData);
  const mplusDungeonDetailsByName = useMythicDungeonDetails('us');
  const mythicSummary = useMemo(
    () => summarizeMythicPlus(mythicPlus, region, seasonPeriods, mplusDungeonDetailsByName),
    [mplusDungeonDetailsByName, mythicPlus, region, seasonPeriods]
  );
  const raiderIoData =
    raiderIoIntegration?.snapshot?.status === 'ok' ? raiderIoIntegration.snapshot.data : null;
  const mythicDisplay = mergeMythicPlusDisplay(mythicSummary, raiderIoData);
  const raidProgress = useMemo(
    () =>
      summarizeCurrentRaidProgress(raidEncounters, region, seasonPeriods, activeRaidInstanceIds)
        ?.topProgress ?? null,
    [activeRaidInstanceIds, raidEncounters, region, seasonPeriods]
  );
  const itemLevel = Number(profile.equipped_item_level) || null;

  return (
    <div className="flex flex-col gap-6">
      <CharacterPageTabs
        value={pageTab}
        onChange={setPageTab}
        details={{
          profile: itemLevel ? `${itemLevel} item level` : 'Gear and talents',
          raiding: formatRaidTopProgress(raidProgress),
          mythic: mythicDisplay.score
            ? `${Math.round(mythicDisplay.score).toLocaleString()} score`
            : 'No score yet',
          vault: `${vaultSlots.open} of ${vaultSlots.total} slots open`,
        }}
      />

      {pageTab === 'profile' && (
        <>
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
            <GearOverview
              gear={profileGear}
              title="Equipped Gear"
              characterRenderUrl={characterMediaUrl}
              characterBackgroundUrl={characterBackgroundUrl}
              characterClassName={characterClass}
              fullWidth
            />
            <div className="card min-w-0 space-y-7 p-5">
              <StatsCard statistics={statistics} />
              <CharacterOverviewCard
                profile={profile}
                professions={professions}
                mythicPlus={mythicDisplay}
                raidProgress={raidProgress}
                vaultSlotsOpen={vaultSlots.open}
                vaultSlotsTotal={vaultSlots.total}
              />
            </div>
          </div>

          <TalentsCard
            activeSpec={activeSpec}
            activeLoadout={activeLoadout}
            talentString={talentString}
            specId={specId}
            tree={tree}
            latestSimcInput={latestSimcInput}
          />
        </>
      )}

      {pageTab === 'mythic' && (
        <MythicPlusCard
          mythicPlus={mythicPlus}
          summary={mythicSummary}
          score={mythicDisplay.score}
          vault={vaultTrackerData}
          dungeonDetailsByName={mplusDungeonDetailsByName}
          region={region}
          raiderIo={raiderIoIntegration}
          onRefreshIntegrations={onRefreshIntegrations}
        />
      )}

      {pageTab === 'raiding' && (
        <RaidSectionCard
          raidEncounters={raidEncounters}
          vault={vaultTrackerData}
          region={region}
          periods={seasonPeriods}
          activeRaidInstanceIds={activeRaidInstanceIds}
          raiderIo={raiderIoIntegration}
          warcraftLogs={warcraftLogsIntegration}
          onRefreshIntegrations={onRefreshIntegrations}
        />
      )}
      {pageTab === 'vault' && (
        <VaultOverviewCard vault={vaultTrackerData} latestSimcInput={latestSimcInput} />
      )}
    </div>
  );
}

function VaultOverviewCard({
  vault,
  latestSimcInput,
}: {
  vault: VaultTrackerData;
  latestSimcInput?: string | null;
}) {
  const vaultItems = useMemo(
    () => parseVaultRewardsFromSimcInput(latestSimcInput) as VaultRewardItem[],
    [latestSimcInput]
  );
  const { open, total } = countVaultSlots(vault);

  return (
    <>
      <div className="card p-5 sm:p-6">
        <div className="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-xl font-semibold text-white tabular-nums">
            {open} of {total} slots open
          </h2>
          <p className="text-sm text-zinc-300">{describeNextVaultStep(vault)}</p>
        </div>
        <div className="space-y-6">
          <VaultSlotTiles kind="raid" data={vault} />
          <VaultSlotTiles kind="mythic" data={vault} />
        </div>
      </div>

      {vaultItems.length > 0 && (
        <div className="card p-5 sm:p-6">
          <PanelSection title="Vault item choices">
            <VaultRewardsGrid items={vaultItems} />
          </PanelSection>
        </div>
      )}
    </>
  );
}

/** The wide list on the left and the narrow summary on the right of the Raiding and Mythic+ tabs. */
function SplitLayout({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="card min-w-0 p-5 sm:p-6">{main}</div>
      <div className="flex min-w-0 flex-col gap-6">{side}</div>
    </div>
  );
}

function formatRelative(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return 'Unknown time';
  const deltaMs = Date.now() - timestamp;
  if (deltaMs <= 0) return 'Just now';
  const hours = Math.floor(deltaMs / (60 * 60 * 1000));
  if (hours < 24) return `${hours || 1}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function MythicPlusCard({
  mythicPlus,
  summary,
  score,
  vault,
  dungeonDetailsByName,
  region,
  raiderIo,
  onRefreshIntegrations,
}: {
  mythicPlus: MythicPlusPayload;
  summary: CharacterMythicPlusSummary | null;
  score: number | null;
  vault: VaultTrackerData;
  dungeonDetailsByName: ReturnType<typeof useMythicDungeonDetails>;
  region?: string;
  raiderIo: CharacterIntegrationState<RaiderIoData> | null;
  onRefreshIntegrations?: () => void;
}) {
  const [view, setView] = useState<'best' | 'recent'>('best');
  const [seasonDungeons, setSeasonDungeons] = useState<
    Array<Pick<DungeonInfo, 'name' | 'image_url'>>
  >([]);
  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([getDungeonData(), listInstances()]).then(
      ([dungeonResult, instancesResult]) => {
        if (cancelled) return;
        const apiDungeons =
          dungeonResult.status === 'fulfilled' &&
          Array.isArray(dungeonResult.value.rotation_dungeons)
            ? dungeonResult.value.rotation_dungeons
            : [];
        const instances: Instance[] =
          instancesResult.status === 'fulfilled' ? instancesResult.value : [];
        const mplusBucket = instances.find(
          (instance) =>
            instance.id === -1 && (instance.current_season || instance.type === 'mplus-chest')
        );
        const currentRotation = (mplusBucket?.encounters || []).map((dungeon) => ({
          name: dungeon.name,
          image_url: dungeon.image_url,
        }));
        setSeasonDungeons(currentRotation.length > 0 ? currentRotation : apiDungeons);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const raiderIoData = raiderIo?.snapshot?.status === 'ok' ? raiderIo.snapshot.data : null;
  const dungeonBests = useMemo(() => {
    const normalize = (dungeon: string) => dungeon.toLowerCase().replace(/[^a-z0-9]/g, '');
    return getMythicDungeonBests(mythicPlus, seasonDungeons, dungeonDetailsByName).map((best) => {
      if (best.level) return best;
      // Raider.IO can know a run that Blizzard has not sent.
      const run = raiderIoData?.best_runs.find(
        ({ dungeon }) => normalize(dungeon) === normalize(best.dungeon)
      );
      return run?.level
        ? { ...best, level: run.level, score: run.score === null ? null : Math.round(run.score) }
        : best;
    });
  }, [mythicPlus, seasonDungeons, dungeonDetailsByName, raiderIoData]);
  const seasonLoaded = Array.isArray(mythicPlus?.season_best_runs);
  const weakest = sortByRoomToImprove(dungeonBests)[0];
  const recentRuns = summary?.recentRuns ?? [];

  return (
    <SplitLayout
      main={
        <>
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="section-title">
              {view === 'best' ? 'Best run in each dungeon' : 'Recent runs'}
            </h2>
            <button
              type="button"
              onClick={() => setView(view === 'best' ? 'recent' : 'best')}
              className="text-gold text-sm font-semibold hover:underline"
            >
              {view === 'best' ? 'Recent runs' : 'Best runs'}
            </button>
          </div>
          {view === 'best' ? (
            <MythicDungeonBests dungeons={dungeonBests} seasonLoaded={seasonLoaded} />
          ) : recentRuns.length > 0 ? (
            <ul>
              {recentRuns.map((run) => (
                <li
                  key={run.id}
                  className="border-border flex items-start justify-between gap-6 border-t py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-white">
                      {run.dungeon} <span className="font-semibold tabular-nums">+{run.level}</span>
                    </p>
                    <RunMembers members={run.members} region={region} />
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p
                      className={`font-semibold ${runTimeClass(run.timed)}`}
                      title={runTimeTitle(run.timed)}
                    >
                      {run.duration}
                      {run.clockDelta ? ` (${run.clockDelta})` : ''}
                    </p>
                    <p className="text-xs text-zinc-400">{formatRelative(run.timestamp)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-300">Blizzard has no recent runs for this character.</p>
          )}
        </>
      }
      side={
        <div className="card space-y-7 p-5 sm:p-6">
          <PanelSection title="Season score">
            <p className="text-gold mb-2 text-4xl leading-tight font-semibold tabular-nums">
              {score ? Math.round(score).toLocaleString() : 'None yet'}
            </p>
            <RaiderIoRanks ranks={raiderIoData?.ranks ?? null} />
          </PanelSection>
          <PanelSection title="Mythic+ vault this week">
            <VaultSlotList kind="mythic" data={vault} />
          </PanelSection>
          {weakest && seasonLoaded && (
            <PanelSection title="Most room to improve">
              <p className="text-sm text-zinc-300">
                {weakest.level
                  ? `${weakest.dungeon}${weakest.score ? `, ${weakest.score} rating` : ''}.${weakest.timed === false ? ' Your best run there was over time.' : ''}`
                  : `${weakest.dungeon}. You have no run there this season.`}
              </p>
            </PanelSection>
          )}
          <RaiderIoStatus state={raiderIo} onRefresh={onRefreshIntegrations} />
        </div>
      }
    />
  );
}

function RunMembers({ members, region }: { members: CharacterRunMember[]; region?: string }) {
  if (members.length === 0) return null;
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-400">
      {members.slice(0, 5).map((member, index) => {
        const memberName =
          member?.profile?.name ||
          member?.character?.name ||
          member?.character_name ||
          member?.name ||
          'Player';
        const memberRealm =
          member?.profile?.realm?.name ||
          member?.profile?.realm?.slug ||
          member?.character?.realm?.name ||
          member?.character?.realm?.slug ||
          member?.realm ||
          '';
        const memberClass =
          member?.profile?.character_class?.name ||
          member?.specialization?.name ||
          member?.character_class?.name ||
          (typeof member?.class === 'object' ? member.class?.name : member?.class) ||
          '';
        const title = [memberName, memberRealm, memberClass].filter(Boolean).join(', ');
        const link = getMemberProfileHref(member, region);
        const key = `${memberName}-${index}`;
        if (!link) {
          return (
            <span key={key} title={title}>
              {memberName}
            </span>
          );
        }
        return link.external ? (
          <a
            key={key}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            title={title}
            className="hover:text-gold hover:underline"
          >
            {memberName}
          </a>
        ) : (
          <Link
            key={key}
            href={link.href}
            title={title}
            className="hover:text-gold hover:underline"
          >
            {memberName}
          </Link>
        );
      })}
    </p>
  );
}

const SEASON_RAIDS = 'season';
const ALL_RAIDS = 'all';

/** Every raid once. Blizzard also repeats current raids under a generic "Current Season" group. */
function listRaids(raidEncounters: RaidEncountersPayload): CharacterRaidProgression[] {
  const { raids } = parseRaidProgressionData(raidEncounters);
  const named = new Set(
    raids
      .filter((raid) => !isCurrentExpansionPlaceholder(raid.expansionLabel))
      .map((raid) => raid.name)
  );
  return raids.filter(
    (raid) => !isCurrentExpansionPlaceholder(raid.expansionLabel) || !named.has(raid.name)
  );
}

function RaidSectionCard({
  raidEncounters,
  vault,
  region,
  periods,
  activeRaidInstanceIds,
  raiderIo,
  warcraftLogs,
  onRefreshIntegrations,
}: {
  raidEncounters: RaidEncountersPayload;
  vault: VaultTrackerData;
  region: string;
  periods?: Array<Record<string, unknown>>;
  activeRaidInstanceIds?: number[];
  raiderIo: CharacterIntegrationState<RaiderIoData> | null;
  warcraftLogs: CharacterIntegrationState<WarcraftLogsData> | null;
  onRefreshIntegrations?: () => void;
}) {
  const [expansionChoice, setExpansionChoice] = useState<string | null>(null);
  const [raidChoice, setRaidChoice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<RaidViewMode>('overall');

  const raids = useMemo(() => listRaids(raidEncounters), [raidEncounters]);
  const seasonRaids = useMemo(() => {
    const ids = new Set(activeRaidInstanceIds ?? []);
    return raids.filter(
      (raid) =>
        (raid.id !== null && ids.has(raid.id)) ||
        raid.bosses.some((boss) => boss.id !== null && ids.has(boss.id))
    );
  }, [activeRaidInstanceIds, raids]);
  const expansionOptions = useMemo(
    () =>
      getRaidExpansionOptions(raidEncounters).filter(
        ({ key }) => key === 'all' || raids.some((raid) => raid.expansionKey === key)
      ),
    [raidEncounters, raids]
  );

  // The options run from newest to oldest, so the first real one is the current expansion.
  const expansion =
    expansionChoice ?? expansionOptions.find((option) => option.key !== 'all')?.key ?? 'all';
  const expansionRaids = raids.filter(
    (raid) => expansion === 'all' || raid.expansionKey === expansion
  );
  const expansionSeasonRaids = expansionRaids.filter((raid) => seasonRaids.includes(raid));
  const raidFilter = raidChoice ?? (expansionSeasonRaids.length > 0 ? SEASON_RAIDS : ALL_RAIDS);
  const visibleRaids =
    raidFilter === SEASON_RAIDS
      ? expansionSeasonRaids
      : raidFilter === ALL_RAIDS
        ? expansionRaids
        : expansionRaids.filter((raid) => raid.key === raidFilter);

  const nextSteps = describeNextBosses(expansionSeasonRaids);
  const raiderIoData = raiderIo?.snapshot?.status === 'ok' ? raiderIo.snapshot.data : null;

  return (
    <SplitLayout
      main={
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <select
              aria-label="Raid expansion"
              value={expansion}
              onChange={(event) => {
                setExpansionChoice(event.target.value);
                setRaidChoice(null);
              }}
              className="field-sm w-full sm:w-[180px]"
              style={{ colorScheme: 'dark' }}
            >
              {expansionOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Raid"
              value={raidFilter}
              onChange={(event) => setRaidChoice(event.target.value)}
              className="field-sm w-full sm:w-[220px]"
              style={{ colorScheme: 'dark' }}
            >
              {expansionSeasonRaids.length > 0 && (
                <option value={SEASON_RAIDS}>This season&apos;s raids</option>
              )}
              <option value={ALL_RAIDS}>All raids</option>
              {expansionRaids.map((raid) => (
                <option key={raid.key} value={raid.key}>
                  {raid.name}
                </option>
              ))}
            </select>
            <div className="flex gap-1 sm:ml-auto" role="group" aria-label="Kills to count">
              {(
                [
                  ['overall', 'All time'],
                  ['weekly', 'This week'],
                ] as Array<[RaidViewMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === mode ? 'bg-gold/15 text-gold' : 'text-zinc-300 hover:bg-white/5'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <RaidProgressionGrid
            raids={visibleRaids}
            viewMode={viewMode}
            weekStart={getWeeklyResetStartMs(region, new Date(), periods)}
            warcraftLogs={
              warcraftLogs?.snapshot?.status === 'ok' ? warcraftLogs.snapshot.data : null
            }
          />
        </>
      }
      side={
        <>
          <div className="card space-y-7 p-5 sm:p-6">
            <PanelSection title="Raid vault this week">
              <VaultSlotList kind="raid" data={vault} />
            </PanelSection>
            {nextSteps.length > 0 && (
              <PanelSection title="Next up">
                <div className="space-y-2 text-sm text-zinc-300">
                  {nextSteps.map((step) => (
                    <p key={step}>{step}</p>
                  ))}
                </div>
              </PanelSection>
            )}
            {raiderIoData && (
              <RaiderIoAchievements
                achievements={raiderIoData.raid_achievements}
                raidNames={(expansionSeasonRaids.length > 0
                  ? expansionSeasonRaids
                  : expansionRaids
                ).map((raid) => raid.name)}
              />
            )}
            <RaiderIoStatus state={raiderIo} onRefresh={onRefreshIntegrations} />
          </div>
          <WarcraftLogsRaidCard warcraftLogs={warcraftLogs} onRefresh={onRefreshIntegrations} />
        </>
      }
    />
  );
}

export function StatsCard({ statistics }: { statistics: CharacterStatisticsPayload }) {
  const stats = useMemo(() => normalizeLiveCharacterStats(statistics), [statistics]);
  if (!stats) {
    return (
      <PanelSection title="Stats">
        <p className="text-sm text-zinc-400">Blizzard has no stats for this character right now.</p>
      </PanelSection>
    );
  }

  const ratings: Array<[string, SnapshotSecondaryStat | null]> = [
    ['Crit', stats.crit],
    ['Haste', stats.haste],
    ['Mastery', stats.mastery],
    ['Versatility', stats.versatility],
  ];

  return (
    <PanelSection title="Stats">
      {stats.primary && (
        <DetailRow
          label={stats.primary.label}
          value={Math.round(stats.primary.value).toLocaleString()}
        />
      )}
      {stats.stamina && <DetailRow label="Stamina" value={stats.stamina.value.toLocaleString()} />}
      <table className="mt-3 w-full text-sm tabular-nums">
        <thead className="text-xs text-zinc-400">
          <tr>
            <th scope="col" className="pb-1.5 text-left font-medium">
              <span className="sr-only">Stat</span>
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              Rating
            </th>
            <th scope="col" className="w-24 pb-1.5 text-right font-medium">
              Percent
            </th>
          </tr>
        </thead>
        <tbody>
          {ratings.map(([label, stat]) => (
            <tr key={label} className="border-border border-t">
              <th scope="row" className="py-2 text-left font-normal text-zinc-300">
                {label}
              </th>
              <td className="py-2 text-right text-zinc-300">
                {stat?.rating?.toLocaleString() ?? '-'}
              </td>
              <td className="py-2 text-right font-semibold text-white">
                {stat?.percent == null ? '-' : `${stat.percent.toFixed(2)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PanelSection>
  );
}

function TalentsCard({
  activeSpec,
  activeLoadout,
  talentString,
  specId,
  tree,
  latestSimcInput,
}: {
  activeSpec: CharacterSpecialization | null;
  activeLoadout: CharacterTalentLoadout | null;
  talentString: string | null;
  specId: number | null;
  tree: TalentTreeData | null;
  latestSimcInput?: string | null;
}) {
  const loading = specId !== null && !tree;
  const simcLoadouts = useMemo(() => {
    if (!latestSimcInput) return [] as TalentLoadoutParsed[];
    const parsed = parseTalentLoadouts(latestSimcInput);
    const seen = new Set<string>();
    const out: TalentLoadoutParsed[] = [];
    for (const loadout of parsed) {
      const key = String(loadout.talentString || '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(loadout);
    }
    return out;
  }, [latestSimcInput]);
  const [selectedSimcTalent, setSelectedSimcTalent] = useState('');
  useEffect(() => {
    if (simcLoadouts.length === 0) {
      setSelectedSimcTalent('');
      return;
    }
    const active =
      simcLoadouts.find((l) => l.isActive)?.talentString || simcLoadouts[0]?.talentString || '';
    setSelectedSimcTalent(active);
  }, [simcLoadouts]);
  const displayedTalentString = selectedSimcTalent || talentString;

  if (!activeSpec) {
    return (
      <div className="card p-5">
        <h2 className="section-title mb-2">Talents</h2>
        <p className="text-sm text-zinc-300">
          Blizzard has no talents for this character right now.
        </p>
      </div>
    );
  }

  const talentNames = [
    ...(activeLoadout?.selected_class_talents || []),
    ...(activeLoadout?.selected_spec_talents || []),
    ...(activeLoadout?.selected_hero_talents || []),
    ...(activeSpec?.talents || []),
  ]
    .map((talent: CharacterTalentSelection) => talent.tooltip_spell?.name || talent.talent?.name)
    .filter((name): name is string => Boolean(name));

  return (
    <div className="card p-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="section-title">Talents</h2>
        {simcLoadouts.length > 1 && (
          <select
            aria-label="Talent build"
            value={selectedSimcTalent}
            onChange={(e) => setSelectedSimcTalent(e.target.value)}
            className="field-sm w-full min-w-0 sm:w-auto sm:min-w-[180px]"
            style={{ colorScheme: 'dark' }}
          >
            {simcLoadouts.map((loadout, idx) => (
              <option key={`${loadout.name}-${idx}`} value={loadout.talentString}>
                {loadout.name}
                {loadout.isActive && loadout.name.toLowerCase() !== 'active' ? ' (active)' : ''}
              </option>
            ))}
          </select>
        )}
        {displayedTalentString && (
          <Link
            href={`/talent-playground?talent=${encodeURIComponent(displayedTalentString)}&name=${encodeURIComponent('Character Build')}`}
            className="text-gold ml-auto text-sm font-semibold hover:underline"
          >
            Open in Playground
          </Link>
        )}
      </div>

      {displayedTalentString ? (
        <div
          className="transition-opacity duration-500 motion-reduce:transition-none"
          style={{ opacity: loading ? 0.3 : 1 }}
        >
          <TalentTree talentString={displayedTalentString} specId={specId ?? undefined} bare />
        </div>
      ) : (
        <p className="text-sm text-zinc-300">
          {talentNames.length > 0 ? talentNames.join(', ') : 'No talents to show.'}
        </p>
      )}
    </div>
  );
}

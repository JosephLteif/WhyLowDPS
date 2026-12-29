import WowIcon from '../shared/WowIcon';
import { Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResultItem, TopGearResult } from '../../lib/types';
import { specDisplayName } from '../../lib/types';
import type { EnchantInfo, GemInfo, ItemInfo } from '../../lib/useItemInfo';
import { getIconUrl } from '../../lib/useItemInfo';
import type { Instance } from '../../drop-finder/types';
import { calculateAverageIlevel } from '../../lib/ilevel';
import {
  formatUpgradePreviewLabel,
} from '../../lib/upgrade-preview';
import { readUsedTraits } from '../../lib/expansion-traits';
import { boostDelta, findAppliedBoost } from '../../lib/itemBoosts';
import { useItemBoosts } from '../../lib/useGameContext';
import ExpansionTraitBadges from './ExpansionTraitBadges';
import ItemTag from './ItemTag';
import { useDpsMetric } from '../DpsMetricContext';
import { MeaningfulDifferenceIndicator } from '../ResultInsights';
import { ROW_GRID, ROW_NUMBERS_GRID } from './rowGrid';
import {
  AUGMENT_RUNE_OPTIONS,
  FLASK_OPTIONS,
  FOOD_OPTIONS,
  type OptionEntry,
  POTION_OPTIONS,
  TEMP_ENCHANT_OPTIONS,
} from '../../lib/sim-options-catalog';

function extractTierLevelLabel(item?: {
  upgrade?: string;
  tag?: string;
}): string {
  if (!item) return '';
  const candidates = [String(item.upgrade || ''), String(item.tag || '')];
  for (const candidate of candidates) {
    const segments = candidate
      .split(/\s*->\s*/)
      .map((segment) => segment.trim())
      .filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const match = segments[i].match(/^([A-Za-z]+)\s+(\d+)\s*\/\s*(\d+)$/);
      if (match) {
        return `${match[1]} ${match[2]}/${match[3]}`;
      }
    }
  }
  return '';
}

function dropBaselineKey(item: ResultItem): string {
  const slot = String(item.slot || '').toLowerCase();
  const itemId = Number(item.item_id || 0);
  const sourceType = String(item.source_type || '')
    .toLowerCase()
    .trim();
  const instance = String(item.instance_name || '')
    .toLowerCase()
    .trim();
  const encounter = String(item.encounter || '')
    .toLowerCase()
    .trim();
  return `${slot}:${itemId}:${sourceType}:${instance}:${encounter}`;
}

interface ResultRowProps {
  result: TopGearResult;
  rank?: number;
  baseDps: number;
  dpsError?: number;
  equippedGear?: Record<string, ResultItem>;
  baseAvgIlevel: number;
  isBest: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  itemInfoMap: Record<number, ItemInfo>;
  enchantInfoMap: Record<number, EnchantInfo>;
  gemInfoMap: Record<number, GemInfo>;
  currencies?: Record<string, { id: number; name: string; icon: string }>;
  dropBaselineIlevelByKey?: Record<string, number>;
  exactStatsStatus?: 'idle' | 'loading' | 'ready' | 'error' | 'same_base';
  exactStatsLabel?: string;
  onLoadExactStats?: () => void;
  exactStatsButtonLabel?: string;
  exactStatsButtonDisabled?: boolean;
  onAddToWishlist?: () => void;
  isWishlisted?: boolean;
  wishlistButtonDisabled?: boolean;
  sourceInstances?: Instance[];
  baselineTierBySlot?: Record<string, string>;
  /** For Mythic+, where any boss can be the source. */
  hideDungeonBosses?: boolean;
}

const CONSUMABLE_OPTION_BY_TOKEN: Record<string, OptionEntry> = Object.fromEntries(
  [
    ...FLASK_OPTIONS,
    ...FOOD_OPTIONS,
    ...POTION_OPTIONS,
    ...AUGMENT_RUNE_OPTIONS,
    ...TEMP_ENCHANT_OPTIONS,
  ]
    .filter((opt) => opt.token)
    .map((opt) => [String(opt.token), opt])
);

function consumableTierSquareClass(label: string): string {
  const text = label.toLowerCase();
  if (text.includes('gold')) return 'border-amber-300/70 bg-amber-500';
  if (text.includes('silver')) return 'border-zinc-300/70 bg-zinc-300';
  if (text.includes('bronze')) return 'border-orange-400/70 bg-orange-500';
  return 'border-zinc-500/50 bg-zinc-500/40';
}

function consumableCheckClass(): string {
  return 'border-zinc-300/70 bg-zinc-300';
}

function consumableTierFromOption(token: string): number {
  const m = token.match(/_(\d)$/);
  if (!m) return 0;
  const q = Number(m[1]);
  return Number.isFinite(q) ? q : 0;
}

function consumableTierFromLabel(label: string): number {
  const m = String(label).match(/\((gold|silver|bronze)\)\s*$/i);
  if (!m) return 0;
  const q = m[1].toLowerCase();
  if (q === 'gold') return 3;
  if (q === 'silver') return 2;
  if (q === 'bronze') return 1;
  return 0;
}

function consumableLabelFromToken(token: string, fallbackCategory: string): string {
  const opt = CONSUMABLE_OPTION_BY_TOKEN[token];
  if (opt?.label?.trim()) return opt.label.trim();
  return `${fallbackCategory}: ${token}`;
}

export default function ResultRow({
  result,
  rank,
  baseDps,
  dpsError,
  equippedGear,
  baseAvgIlevel,
  isBest,
  isSelected,
  onSelect,
  itemInfoMap,
  enchantInfoMap,
  gemInfoMap,
  currencies,
  dropBaselineIlevelByKey = {},
  exactStatsStatus = 'idle',
  exactStatsLabel,
  onLoadExactStats,
  exactStatsButtonLabel,
  exactStatsButtonDisabled = false,
  onAddToWishlist,
  isWishlisted = false,
  wishlistButtonDisabled = false,
  sourceInstances = [],
  baselineTierBySlot = {},
  hideDungeonBosses = false,
}: ResultRowProps) {
  const { label: dpsLabel, percentDigits } = useDpsMetric();
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const isEquipped = result.items.length === 0 || result.name.startsWith('Currently Equipped');
  const hasTalentBuild = !!result.talent_build;

  const talentBadge = hasTalentBuild ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-purple-500/10 px-2 py-0.5 text-2xs font-medium">
      {result.talent_spec && (
        <span className="text-purple-300">{specDisplayName(result.talent_spec)}</span>
      )}
      <span className="text-purple-400/70">{result.talent_build}</span>
    </span>
  ) : null;

  const changedItems = result.items.filter((it) => !it.is_kept && it.item_id > 0);
  const consumableSetLabel = useMemo(() => {
    const meta = result.items.find((it) => {
      const row = it as unknown as { consumable_set?: string; heatmap_kind?: string };
      return (
        (row.consumable_set && row.consumable_set.trim().length > 0) ||
        row.heatmap_kind === 'consumable'
      );
    }) as (ResultItem & { consumable_set?: string; consumable_flask?: string }) | undefined;
    if (!meta) return '';
    if (meta.consumable_set && meta.consumable_set.trim().length > 0) return meta.consumable_set;
    if (meta.consumable_flask && meta.consumable_flask.trim().length > 0) {
      return `Flask: ${meta.consumable_flask}`;
    }
    return '';
  }, [result.items]);
  const consumableBadges = useMemo(() => {
    const meta = result.items.find((it) => {
      const row = it as unknown as {
        consumable_flask?: string;
        consumable_food?: string;
        consumable_potion?: string;
        consumable_augmentation?: string;
        consumable_temporary_enchant?: string;
      };
      return !!(
        row.consumable_flask ||
        row.consumable_food ||
        row.consumable_potion ||
        row.consumable_augmentation ||
        row.consumable_temporary_enchant
      );
    }) as
      | (ResultItem & {
          consumable_flask?: string;
          consumable_food?: string;
          consumable_potion?: string;
          consumable_augmentation?: string;
          consumable_temporary_enchant?: string;
        })
      | undefined;
    if (!meta) return [];
    const entries: Array<{ category: string; token: string }> = [
      { category: 'Flask', token: String(meta.consumable_flask || '').trim() },
      { category: 'Food', token: String(meta.consumable_food || '').trim() },
      { category: 'Potion', token: String(meta.consumable_potion || '').trim() },
      { category: 'Augmentation', token: String(meta.consumable_augmentation || '').trim() },
      { category: 'Temp Enchant', token: String(meta.consumable_temporary_enchant || '').trim() },
    ].filter((e) => e.token.length > 0);
    return entries;
  }, [result.items]);
  const changedSlots = new Set(changedItems.map((it) => it.slot));
  const hasConsumableOnlyEquippedRow =
    !isEquipped && changedItems.length === 0 && consumableBadges.length > 0;
  // Only the trait choices differ, so say that the gear stays the same.
  const hasTraitOnlyRow =
    !isEquipped && changedItems.length === 0 && !!readUsedTraits(result.expansion_traits);

  const showBothRings = changedSlots.has('finger1') || changedSlots.has('finger2');
  const showBothTrinkets = changedSlots.has('trinket1') || changedSlots.has('trinket2');

  const displayItems = result.items.filter((it) => {
    if (!it.is_kept) return it.item_id > 0;
    if (showBothRings && (it.slot === 'finger1' || it.slot === 'finger2')) return true;
    return showBothTrinkets && (it.slot === 'trinket1' || it.slot === 'trinket2');

  });

  const itemBoosts = useItemBoosts();
  const itemReasonState = useMemo(() => {
    const bySlot: Record<
      string,
      {
        ilevel: number;
        ilevelChange: number;
        tierText?: string;
        ilevelTooltip?: string;
        gemChanged: boolean;
        enchantChanged: boolean;
      }
    > = {};
    for (const it of changedItems) {
      const equipped = equippedGear?.[it.slot];
      const currentIlevel = Number(equipped?.ilevel || 0);
      const nextIlevel = Number(it.ilevel || 0);
      const currentGem = Number(equipped?.gem_id || 0);
      const nextGem = Number(it.gem_id || 0);
      const currentEnchant = Number(equipped?.enchant_id || 0);
      const nextEnchant = Number(it.enchant_id || 0);
      const upgradeCosts = (it as any).upgrade_costs || (it as any).costs;
      const hasUpgradeCosts =
        !!upgradeCosts &&
        Object.values(upgradeCosts as Record<string, number>).some((v) => Number(v || 0) > 0);
      const itemKey = dropBaselineKey(it);
      const baselineDropIlevel = Number(dropBaselineIlevelByKey[itemKey] || 0);
      const inferredNeedsUpgrade = baselineDropIlevel > 0 && nextIlevel > baselineDropIlevel;
      const needsUpgradeAction =
        Number(it.upgrade_levels || 0) > 0 || hasUpgradeCosts || inferredNeedsUpgrade;

      const ilvlChanged = currentIlevel > 0 && nextIlevel !== currentIlevel;
      const trackSteps = formatUpgradePreviewLabel({
        upgradeLabel: String(it.upgrade || '') || extractTierLevelLabel(it) || '',
        equippedUpgradeLabel: String(equipped?.upgrade || ''),
        equippedTierLevelLabel: extractTierLevelLabel(equipped) || baselineTierBySlot[it.slot] || '',
        itemTierLevelLabel: extractTierLevelLabel(it),
        itemIlevel: Number(it.ilevel || 0),
        equippedIlevel: Number(equipped?.ilevel || 0),
        upgradeLevels: Number(it.upgrade_levels || 0),
        boostIlevelDelta: boostDelta(findAppliedBoost(it, itemBoosts)),
      });
      // Only an upgrade of the item you wear has a real step before it. For other items the first
      // step can be a guess from the item levels.
      const isWornItem = !!equipped && Number(equipped.item_id) === Number(it.item_id);
      const tierText = isWornItem ? trackSteps : trackSteps.split(/\s*->\s*/).pop() || '';

      bySlot[it.slot] = {
        ilevel: nextIlevel,
        ilevelChange: ilvlChanged && nextIlevel > 0 ? nextIlevel - currentIlevel : 0,
        tierText,
        ilevelTooltip:
          ilvlChanged || needsUpgradeAction
            ? inferredNeedsUpgrade && baselineDropIlevel > 0
              ? `${it.slot}: drop iLvl ${baselineDropIlevel} -> ${nextIlevel}`
              : `${it.slot}: ${currentIlevel || 0} -> ${nextIlevel}`
            : undefined,
        gemChanged: nextGem !== currentGem && nextGem > 0,
        enchantChanged: nextEnchant !== currentEnchant && nextEnchant > 0,
      };
    }
    return bySlot;
  }, [changedItems, equippedGear, dropBaselineIlevelByKey, baselineTierBySlot, itemBoosts]);

  const ilvlGain = useMemo(() => {
    if (!equippedGear || !baseAvgIlevel) return 0;
    const gearSet = { ...equippedGear };
    for (const it of result.items) {
      if (!it.is_kept && it.item_id === 0 && it.slot === 'off_hand') {
        delete gearSet.off_hand;
      } else if (!it.is_kept && it.item_id > 0) {
        gearSet[it.slot] = it;
      }
    }
    const newIlevel = calculateAverageIlevel(gearSet as any);
    return newIlevel - baseAvgIlevel;
  }, [equippedGear, baseAvgIlevel, result.items]);

  const costsDisplay = useMemo(() => {
    // Try to find pre-aggregated costs first
    let costs = result.items.find((it) => it.__kind === 'total_upgrade_costs')?.costs;

    // If not found, manually aggregate from individual items
    if (!costs) {
      const manual: Record<string, number> = {};
      let foundAny = false;
      for (const it of result.items) {
        if (!it.is_kept && it.upgrade_costs) {
          for (const [cid, amt] of Object.entries(it.upgrade_costs)) {
            manual[cid] = (manual[cid] || 0) + amt;
            foundAny = true;
          }
        }
      }
      if (foundAny) costs = manual;
    }

    if (!costs || !currencies) return null;

    const entries = Object.entries(costs).sort((a, b) => Number(a[0]) - Number(b[0]));
    if (entries.length === 0) return null;

    return (
      <div className="flex items-center gap-2">
        {entries.map(([cid, amount]) => {
          const meta = currencies[cid];
          if (!meta) return null;
          return (
            <a
              key={cid}
              href={`https://www.wowhead.com/currency=${cid}`}
              className="flex items-center gap-1 text-xs text-gold/70 no-underline"
              title={meta.name}
              data-wowhead={`currency=${cid}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.preventDefault()}
            >
              <WowIcon icon={meta.icon} alt="" className="h-3 w-3 rounded-sm opacity-80" />
              <span className="tabular-nums">{amount}</span>
            </a>
          );
        })}
      </div>
    );
  }, [result.items, currencies]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onMouseDown = (e: MouseEvent) => {
      if (
        contextMenuRef.current &&
        e.target instanceof Node &&
        contextMenuRef.current.contains(e.target)
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const consumableList = (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {consumableBadges.map(({ category, token }) => {
        const opt = CONSUMABLE_OPTION_BY_TOKEN[token];
        const label = consumableLabelFromToken(token, category);
        const icon = opt?.icon
          ? getIconUrl(opt.icon) ||
            `https://wow.zamimg.com/images/wow/icons/small/${opt.icon}.jpg`
          : '';
        const itemId = Number(opt?.itemId || 0);
        const tier =
          consumableTierFromLabel(label) || consumableTierFromOption(token);
        const tierLabel =
          tier >= 3 ? 'Gold' : tier === 2 ? 'Silver' : tier === 1 ? 'Bronze' : '';
        const showTierSquare = tier > 0;
        return (
          <a
            key={`${category}:${token}`}
            className="inline-flex items-center gap-1.5 rounded border border-gold/25 bg-gold/[0.07] px-1.5 py-0.5 text-xs text-gold/90"
            title={`${category}: ${label}`}
            data-wowhead={itemId > 0 ? `item=${itemId}` : undefined}
            href={
              itemId > 0 ? `https://www.wowhead.com/item=${itemId}` : undefined
            }
            onClick={(e) => e.preventDefault()}
          >
            {icon ? (
              <img src={icon} alt="" className="h-3.5 w-3.5 rounded-[2px]" />
            ) : null}
            <span className="text-gold/85">
              {label.replace(/\s*\((Gold|Silver|Bronze)\)\s*$/i, '')}
            </span>
            {showTierSquare ? (
              tier === 1 ? (
                <span
                  className={`inline-flex h-3 w-3 items-center justify-center rounded-[2px] border ${consumableCheckClass()}`}
                >
                  <span className="h-1.5 w-1.5 rounded-[1px] bg-black/70" />
                </span>
              ) : (
                <span
                  className={`h-3 w-3 rounded-[2px] border ${consumableTierSquareClass(tierLabel)}`}
                />
              )
            ) : null}
          </a>
        );
      })}
    </div>
  );

  // Your own gear splits the list: gains above it, losses below it.
  if (isEquipped) {
    return (
      <div
        onClick={onSelect}
        className={`cursor-pointer rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.04] ${
          isSelected ? 'bg-emerald-500/[0.04] ring-1 ring-emerald-500/50' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {rank != null && (
            <span className="w-6 shrink-0 text-center text-sm text-zinc-300 tabular-nums">{rank}</span>
          )}
          <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-zinc-700" />
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-zinc-100">Current gear</span>
            {talentBadge}
            <span className="text-zinc-300 tabular-nums">
              {Math.round(result.dps).toLocaleString()} {dpsLabel}
            </span>
            {baseAvgIlevel > 0 && (
              <span className="text-zinc-400 tabular-nums">
                iLvl {(baseAvgIlevel + ilvlGain).toFixed(2)}
              </span>
            )}
          </div>
          <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-zinc-700" />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {consumableBadges.length > 0 && consumableList}
          <ExpansionTraitBadges traits={result.expansion_traits} />
        </div>
      </div>
    );
  }

  const wishlistLabel = isWishlisted ? 'Remove from wishlist' : 'Add to wishlist';

  return (
    <div
      onClick={onSelect}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY });
      }}
      className={`relative cursor-pointer overflow-hidden rounded-xl transition-colors hover:bg-white/[0.04] ${
        isSelected && !isBest
          ? 'bg-emerald-500/[0.04] ring-1 ring-emerald-500/50'
          : isBest
            ? `ring-1 ring-gold/30 ${isSelected ? 'bg-gold/[0.05]' : 'bg-transparent'}`
            : ''
      }`}
    >
      <div className={`${ROW_GRID} relative gap-2 px-3 py-2`}>
        <div className="flex min-w-0 items-start gap-2.5">
          {rank != null && (
            <span className="flex h-12 w-6 shrink-0 items-center justify-center text-sm tabular-nums text-zinc-300">
              {rank}
            </span>
          )}

          <div className="min-w-0 flex-1">
            {(() => {
              const hasChangedItems = changedItems.length > 0;

            if (hasConsumableOnlyEquippedRow || hasTraitOnlyRow) {
              return (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-zinc-100">
                    Current gear
                  </span>
                  {talentBadge}
                  {consumableBadges.length > 0 ? (
                    <div className="basis-full pt-0.5">{consumableList}</div>
                  ) : null}
                </div>
              );
            }

            if (!hasChangedItems && hasTalentBuild) {
              return talentBadge;
            }

            return (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {displayItems.map((it, i) =>
                  (() => {
                    const state = itemReasonState[it.slot];
                    return (
                      <ItemTag
                        key={i}
                        item={it}
                        info={it.item_id > 0 ? itemInfoMap[it.item_id] : undefined}
                        enchant={it.enchant_id ? enchantInfoMap[it.enchant_id] : undefined}
                        gem={it.gem_id ? gemInfoMap[it.gem_id] : undefined}
                        ilevel={state?.ilevel}
                        ilevelChange={state?.ilevelChange}
                        tierText={state?.tierText}
                        ilevelTooltip={state?.ilevelTooltip}
                        gemChanged={state?.gemChanged}
                        enchantChanged={state?.enchantChanged}
                        sourceInstances={sourceInstances}
                        hideDungeonBosses={hideDungeonBosses}
                      />
                    );
                  })()
                )}
                {costsDisplay}
                {talentBadge}
                {consumableBadges.length > 0 ? (
                  <div className="basis-full pt-0.5">{consumableList}</div>
                ) : consumableSetLabel ? (
                  <div className="basis-full pt-0.5">
                    <span className="rounded bg-gold/10 px-2 py-0.5 text-xs text-gold">
                      {consumableSetLabel}
                    </span>
                  </div>
                ) : null}
              </div>
            );
            })()}
            <ExpansionTraitBadges traits={result.expansion_traits} />
          </div>
        </div>
        <div className={ROW_NUMBERS_GRID}>
          <span
            className={`flex min-w-0 flex-wrap items-center justify-start gap-x-1.5 text-sm tabular-nums xl:justify-end xl:text-base ${
              result.delta > 0
                ? 'text-emerald-400'
                : result.delta < 0
                  ? 'text-red-400'
                  : 'text-zinc-400'
            }`}
          >
            <span>
              {result.delta !== 0
                ? (result.delta > 0 ? '+' : '') + Math.round(result.delta).toLocaleString()
                : '-'}
            </span>
            {result.delta !== 0 && baseDps > 0 && (
              <span className="text-2xs opacity-85">
                ({result.delta > 0 ? '+' : ''}
                {((result.delta / baseDps) * 100).toFixed(percentDigits)}%)
              </span>
            )}
            {result.delta !== 0 && (
              <MeaningfulDifferenceIndicator
                delta={result.delta}
                dpsError={dpsError}
                resultError={result.dps_error}
              />
            )}
          </span>
          <span className="text-left text-sm tabular-nums text-zinc-200 xl:text-right xl:text-base">
            {Math.round(result.dps).toLocaleString()}
          </span>
          <div className="flex min-w-0 flex-col items-start gap-0.5 xl:items-end">
            <span className="text-sm tabular-nums text-zinc-200 xl:text-base">
              {(baseAvgIlevel + ilvlGain).toFixed(2)}
              {ilvlGain !== 0 && (
                <span
                  className={`ml-1 text-2xs font-bold ${
                    ilvlGain > 0 ? 'text-emerald-400/80' : 'text-red-400/80'
                  }`}
                >
                  ({ilvlGain > 0 ? '+' : ''}
                  {ilvlGain.toFixed(2)})
                </span>
              )}
            </span>
          </div>
          <div className="col-span-3 flex items-center justify-end gap-2 xl:col-span-1 xl:self-center">
            {onAddToWishlist && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onAddToWishlist();
                }}
                disabled={wishlistButtonDisabled}
                title={wishlistLabel}
                aria-label={wishlistLabel}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-60 ${
                  isWishlisted
                    ? 'text-gold hover:bg-gold/15'
                    : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                }`}
              >
                <Star
                  className="h-[18px] w-[18px]"
                  fill={isWishlisted ? 'currentColor' : 'none'}
                  strokeWidth={1.6}
                />
              </button>
            )}
            {onLoadExactStats && exactStatsStatus !== 'same_base' && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onLoadExactStats();
                }}
                disabled={exactStatsButtonDisabled}
                title={exactStatsLabel}
                className="btn-sm w-28 px-2 disabled:cursor-wait"
              >
                {exactStatsButtonLabel || 'Stats sim'}
              </button>
            )}
          </div>
        </div>
      </div>
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="select-menu fixed z-40 min-w-44 text-xs"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {onAddToWishlist && (
            <button
              type="button"
              onClick={() => {
                onAddToWishlist();
                setContextMenu(null);
              }}
              disabled={wishlistButtonDisabled}
              className="select-option disabled:opacity-60"
            >
              {wishlistLabel}
            </button>
          )}
          {onLoadExactStats && exactStatsStatus !== 'same_base' && (
            <button
              type="button"
              onClick={() => {
                onLoadExactStats();
                setContextMenu(null);
              }}
              disabled={exactStatsButtonDisabled}
              className="select-option disabled:cursor-wait disabled:opacity-60"
            >
              {exactStatsButtonLabel || 'Stats sim'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

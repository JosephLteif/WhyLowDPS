import React from 'react';
import { Ellipsis, Plus, ShieldCheck } from 'lucide-react';
import { ResolvedItem } from '../../lib/types';
import type { ItemInfo } from '../../lib/useItemInfo';
import { QUALITY_COLORS } from '../../lib/useItemInfo';
import GearItemRow from '../GearItemRow';

const OFF_SPEC_WARNING = 'This item may not be intended for your spec.';
const EMBELLISHMENT_LIMIT_WARNING =
  'Too many embellished items are selected. Only 2 embellished items can be equipped.';

interface UpgradeOption {
  bonus_id: number;
  level: number;
  max: number;
  name: string;
  fullName: string;
  itemLevel: number;
}

function isTierOrCatalystItem(item: ResolvedItem): boolean {
  if (item.is_catalyst || item.can_catalyst) return true;
  const sourceType = String(item.source_type || '').toLowerCase();
  const tag = String(item.tag || '').toLowerCase();
  const name = String(item.name || '').toLowerCase();
  if (
    sourceType.includes('catalyst') ||
    sourceType.includes('tier') ||
    tag.includes('catalyst') ||
    tag.includes('tier')
  ) {
    return true;
  }
  // Heuristic for class set naming patterns (e.g. "Abyssal Immolator's Grasp")
  return /\b\w+'s\s+(grasp|gauntlets|handguards|gloves|hood|helm|crown|mantle|spaulders|shoulders|raiment|robes|chestguard|waistwrap|girdle|leggings|legguards|greaves|treads|boots)\b/i.test(
    name
  );
}

interface TopGearSlotGroupProps {
  label: string;
  slots: string[];
  equipped: ResolvedItem[];
  alternatives: ResolvedItem[];
  itemInfoMap: Record<number, ItemInfo>;
  onToggle: (item: ResolvedItem) => void;
  onAddClick: (slot: string) => void;
  onUpgradeClick: (item: ResolvedItem) => void;
  onUpgradeSelect: (item: ResolvedItem, opt: UpgradeOption) => void;
  onCatalystConvert: (item: ResolvedItem) => void;
  onOptimize: (item: ResolvedItem) => void;
  canOptimizeItem: (item: ResolvedItem) => boolean;
  shouldShowOptimizeButton?: (item: ResolvedItem) => boolean;
  optimizeDisabledReason?: (item: ResolvedItem) => string | undefined;
  optimizeTitle?: string;
  onItemContextMenu: (item: ResolvedItem, event: React.MouseEvent) => void;
  itemDetails: (item: ResolvedItem) => {
    text: string;
    color?: string;
    kind?: 'text' | 'gemIcon' | 'plain' | 'iconText';
    badgeVariant?: 'neutral' | 'gem' | 'enchant' | 'embellishment' | 'mod' | 'source';
    icon?: string;
    href?: string;
    wowheadData?: string;
    tooltip?: string;
  }[];
  isItemSelected: (item: ResolvedItem) => boolean;
  /** Whether the equipped item is ticked. */
  isEquippedIncluded: (item: ResolvedItem) => boolean;
  onToggleEquipped: (item: ResolvedItem) => void;
  hasLimitWarning?: (item: ResolvedItem) => boolean;
  /** Gets whether everything on the card is ticked already. */
  onToggleAll?: (allSelected: boolean) => void;
  globalSelectionSummary?: {
    text: string;
    tooltip: string;
  } | null;
  hiddenAlternativeCount?: number;
  showingAllAlternatives?: boolean;
  onToggleHiddenAlternatives?: () => void;
  getWowheadUrl: (itemId: number) => string;
  getWowheadData: (item: ResolvedItem) => string;
  getDisplayIlevel?: (item: ResolvedItem) => number;
  itemOverline?: (item: ResolvedItem) => React.ReactNode;
}

export default function TopGearSlotGroup({
  label,
  slots,
  equipped,
  alternatives,
  itemInfoMap,
  onToggle,
  onAddClick,
  onItemContextMenu,
  itemDetails,
  isItemSelected,
  isEquippedIncluded,
  onToggleEquipped,
  hasLimitWarning,
  onToggleAll,
  globalSelectionSummary,
  hiddenAlternativeCount = 0,
  showingAllAlternatives = false,
  onToggleHiddenAlternatives,
  getWowheadUrl,
  getWowheadData,
  itemOverline,
}: TopGearSlotGroupProps) {
  const allSelected = alternatives.every(isItemSelected) && equipped.every(isEquippedIncluded);
  return (
    <div className="card group/card space-y-1.5 px-4 pt-2.5 pb-4 transition-all hover:bg-white/[0.02]">
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-base leading-tight font-semibold text-zinc-100">{label}</h2>
          {globalSelectionSummary && (
            <span
              className="text-2xs text-gold cursor-help font-semibold"
              title={globalSelectionSummary.tooltip}
            >
              {globalSelectionSummary.text}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {onToggleAll && alternatives.length > 1 && (
            <button
              type="button"
              onClick={() => onToggleAll(allSelected)}
              aria-label={`${allSelected ? 'Clear' : 'Select all'}: ${label}`}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              {allSelected ? 'Clear' : 'Select all'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddClick(slots[0])}
            data-tour="loot-browser-trigger"
            aria-label={`Add item: ${label}`}
            title={`Add item: ${label}`}
            className="btn-sm hover:text-gold h-[30px] w-[30px] px-0"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {equipped.map((item, idx) =>
          (() => {
            const showOffSpecWarning = item.off_spec && !isTierOrCatalystItem(item);
            const info = itemInfoMap[item.item_id];
            const nameColor = info
              ? QUALITY_COLORS[info.quality] || item.quality_color
              : item.quality_color;
            return (
              <GearItemRow
                key={`eq-${idx}`}
                icon={item.icon}
                name={item.name}
                nameColor={nameColor}
                specWarning={showOffSpecWarning ? OFF_SPEC_WARNING : undefined}
                limitWarning={hasLimitWarning?.(item) ? EMBELLISHMENT_LIMIT_WARNING : undefined}
                dimmed={showOffSpecWarning === true}
                overline={
                  <>
                    {itemOverline?.(item)}
                    <span
                      role="img"
                      aria-label="Equipped"
                      title={
                        isEquippedIncluded(item)
                          ? 'Equipped'
                          : 'Equipped. Still used if the slot would be empty.'
                      }
                      className="self-center text-emerald-400"
                    >
                      <ShieldCheck
                        className="h-[18px] w-[18px]"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    </span>
                  </>
                }
                details={itemDetails(item)}
                selectable
                showCheckbox={false}
                checked={isEquippedIncluded(item)}
                onToggle={() => onToggleEquipped(item)}
                href={item.item_id > 0 ? getWowheadUrl(item.item_id) : undefined}
                wowheadData={item.item_id > 0 ? getWowheadData(item) : undefined}
                optimized={
                  item.enchant_id > 0 ||
                  item.gem_id > 0 ||
                  (item.gem_ids?.length || 0) > 0 ||
                  (item.embellishment_item_id || 0) > 0
                }
                onContextMenu={(event) => onItemContextMenu(item, event)}
              >
                <button
                  type="button"
                  onClick={(event) => onItemContextMenu(item, event)}
                  onContextMenu={(event) => onItemContextMenu(item, event)}
                  className="-mt-1 -mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
                  title="Item actions"
                  aria-label={`Item actions: ${item.name}`}
                >
                  <Ellipsis className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </GearItemRow>
            );
          })()
        )}

        {equipped.length > 0 && alternatives.length > 0 && (
          <div className="via-border/40 !my-2.5 h-px bg-gradient-to-r from-transparent to-transparent" />
        )}

        {alternatives.map((item, idx) =>
          (() => {
            const showOffSpecWarning = item.off_spec && !isTierOrCatalystItem(item);
            const info = itemInfoMap[item.item_id];
            const nameColor = info
              ? QUALITY_COLORS[info.quality] || item.quality_color
              : item.quality_color;
            return (
              <GearItemRow
                key={`alt-${idx}`}
                icon={item.icon}
                name={item.name}
                nameColor={nameColor}
                specWarning={showOffSpecWarning ? OFF_SPEC_WARNING : undefined}
                limitWarning={hasLimitWarning?.(item) ? EMBELLISHMENT_LIMIT_WARNING : undefined}
                dimmed={showOffSpecWarning === true}
                overline={itemOverline ? itemOverline(item) : undefined}
                details={itemDetails(item)}
                selectable
                showCheckbox={false}
                checked={isItemSelected(item)}
                onToggle={() => onToggle(item)}
                vault={item.origin === 'vault'}
                catalyst={item.is_catalyst}
                href={item.item_id > 0 ? getWowheadUrl(item.item_id) : undefined}
                wowheadData={item.item_id > 0 ? getWowheadData(item) : undefined}
                optimized={
                  item.enchant_id > 0 ||
                  item.gem_id > 0 ||
                  (item.gem_ids?.length || 0) > 0 ||
                  (item.embellishment_item_id || 0) > 0
                }
                onContextMenu={(event) => onItemContextMenu(item, event)}
              >
                <button
                  type="button"
                  onClick={(event) => onItemContextMenu(item, event)}
                  onContextMenu={(event) => onItemContextMenu(item, event)}
                  className="-mt-1 -mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
                  title="Item actions"
                  aria-label={`Item actions: ${item.name}`}
                >
                  <Ellipsis className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </GearItemRow>
            );
          })()
        )}
        {hiddenAlternativeCount > 0 && onToggleHiddenAlternatives ? (
          <div className="text-2xs pt-1 text-center text-zinc-400">
            {showingAllAlternatives ? (
              <button
                type="button"
                onClick={onToggleHiddenAlternatives}
                className="text-gold hover:text-gold/80 font-semibold"
              >
                Hide low level items
              </button>
            ) : (
              <>
                {hiddenAlternativeCount} low level item{hiddenAlternativeCount === 1 ? '' : 's'}{' '}
                hidden.{' '}
                <button
                  type="button"
                  onClick={onToggleHiddenAlternatives}
                  className="text-gold hover:text-gold/80 font-semibold"
                >
                  Show all items
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

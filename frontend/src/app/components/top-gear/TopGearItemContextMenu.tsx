import WowIcon from '../shared/WowIcon';
import { ChevronRight } from 'lucide-react';
import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { ResolvedItem } from '../../lib/types';
import { useDismissOnOutside } from '../../lib/useDismissOnOutside';
import { hasBoostMarker, type ItemBoost } from '../../lib/itemBoosts';
import type { UpgradeCurrency } from './useTopGearState';

interface UpgradeOption {
  bonus_id: number;
  level: number;
  max: number;
  name: string;
  fullName: string;
  itemLevel: number;
  costs?: Record<string, number>;
  discounted?: boolean;
}

interface TopGearItemContextMenuProps {
  item: ResolvedItem | null;
  x: number;
  y: number;
  canAddEnchant: boolean;
  canAddGem: boolean;
  globalAffixesEnabled?: boolean;
  otherTierOptions: UpgradeOption[];
  loadingOtherTierOptions: boolean;
  upgradeOptions: UpgradeOption[];
  upgradeCurrencies: Record<string, UpgradeCurrency>;
  loadingUpgrades: boolean;
  onClose: () => void;
  onLoadUpgradeOptions: (item: ResolvedItem) => Promise<void> | void;
  onLoadOtherTierOptions: () => Promise<void> | void;
  onUpgradeSelect: (item: ResolvedItem, option: UpgradeOption) => void;
  onApplyOtherTier: (item: ResolvedItem, option: UpgradeOption) => void;
  onCatalystConvert: (item: ResolvedItem) => void;
  onOptimize: (item: ResolvedItem) => void;
  onSetOrigin: (item: ResolvedItem, origin: 'bags' | 'vault') => void;
  onSetWishlist: (item: ResolvedItem, enabled: boolean) => void;
  /** Seasonal boost this item qualifies for, if any. */
  boost: ItemBoost | null;
  onSetBoost: (item: ResolvedItem, enabled: boolean) => void;
}

type SubmenuKey = 'upgrade' | 'tier' | 'tags' | null;
type NestedSubmenuKey = 'origin' | null;

const MENU_WIDTH = 224;
const TRACK_WIDTH = 160;
const LEVEL_WIDTH = 208;
const UPGRADE_WIDTH = 340;
const TAGS_WIDTH = 176;
const ORIGIN_WIDTH = 144;
const ROW_HEIGHT = 32;
/** Border and padding around the rows of a panel. */
const PANEL_INSET = 5;
const PANEL_GAP = 4;
const PANEL_CLASS = 'select-menu fixed pointer-events-auto max-h-[22.5rem] overflow-y-auto text-xs';
const ROW_CLASS =
  'select-option justify-between disabled:pointer-events-none disabled:not-[[aria-current=true]]:text-zinc-400';
const OPEN_ROW_CLASS = 'bg-white/[0.07]';

function panelHeight(rows: number): number {
  return Math.min(360, Math.max(1, rows) * ROW_HEIGHT + PANEL_INSET * 2);
}

function rowTop(event: { currentTarget: HTMLElement }): number {
  return event.currentTarget.getBoundingClientRect().top;
}

function ItemLevel({ value }: { value: number }) {
  return (
    <span className="shrink-0 font-semibold tabular-nums">
      <span className="font-normal text-zinc-400">iLvl</span> {value}
    </span>
  );
}

function isWishlist(item: ResolvedItem): boolean {
  const sourceType = String(item.source_type || '').toLowerCase();
  const tag = String(item.tag || '').toLowerCase();
  return sourceType.includes('wishlist') || tag.includes('wishlist');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function getSubmenuPosition(
  parentLeft: number,
  anchorTop: number,
  parentWidth: number,
  panelWidth: number,
  panelHeight: number,
  preferredSide: 'auto' | 'left' | 'right' = 'auto'
): { left: number; top: number } {
  const margin = 8;
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1920;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 1080;

  const canOpenRight = parentLeft + parentWidth + PANEL_GAP + panelWidth <= viewportW - margin;
  const canOpenLeft = parentLeft - panelWidth - PANEL_GAP >= margin;

  // No room beside the menu, as on phones: open below the row, so it stays visible.
  if (!canOpenRight && !canOpenLeft) {
    return {
      left: clamp(parentLeft + 16, margin, Math.max(margin, viewportW - panelWidth - margin)),
      top: clamp(anchorTop + ROW_HEIGHT, margin, viewportH - panelHeight - margin),
    };
  }

  let openRight: boolean;
  if (preferredSide === 'right') {
    openRight = canOpenRight || !canOpenLeft;
  } else if (preferredSide === 'left') {
    openRight = !(canOpenLeft || !canOpenRight);
  } else {
    openRight = canOpenRight || !canOpenLeft;
  }

  const left = openRight
    ? clamp(parentLeft + parentWidth + PANEL_GAP, margin, viewportW - panelWidth - margin)
    : clamp(parentLeft - panelWidth - PANEL_GAP, margin, viewportW - panelWidth - margin);
  const top = clamp(anchorTop - PANEL_INSET, margin, viewportH - panelHeight - margin);

  return { left, top };
}

export default function TopGearItemContextMenu({
  item,
  x,
  y,
  canAddEnchant,
  canAddGem,
  globalAffixesEnabled = false,
  otherTierOptions,
  loadingOtherTierOptions,
  upgradeOptions,
  upgradeCurrencies,
  loadingUpgrades,
  onClose,
  onLoadUpgradeOptions,
  onLoadOtherTierOptions,
  onUpgradeSelect,
  onApplyOtherTier,
  onCatalystConvert,
  onOptimize,
  onSetOrigin,
  onSetWishlist,
  boost,
  onSetBoost,
}: TopGearItemContextMenuProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey>(null);
  const [activeNestedSubmenu, setActiveNestedSubmenu] = useState<NestedSubmenuKey>(null);
  const [activeTierGroup, setActiveTierGroup] = useState<string | null>(null);
  const [upgradeLoadedForUid, setUpgradeLoadedForUid] = useState<string | null>(null);
  // Where the row that opened each panel is, so the panel lines up with it.
  const [submenuTop, setSubmenuTop] = useState(0);
  const [nestedTop, setNestedTop] = useState(0);

  useDismissOnOutside(rootRef, !!item, onClose);

  useEffect(() => {
    if (!item) return;
    setActiveSubmenu(null);
    setActiveNestedSubmenu(null);
    setActiveTierGroup(null);
    setUpgradeLoadedForUid(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  // Keyboard: start in the menu, and go back to the button that opened it.
  useEffect(() => {
    if (!item) return;
    const opener = document.activeElement as HTMLElement | null;
    rootRef.current?.querySelector<HTMLElement>('[role="group"]')?.focus();
    return () => {
      if (document.activeElement === document.body) opener?.focus();
    };
  }, [item]);

  // Opened from the keyboard, a submenu takes focus. With the mouse, only hover marks a row.
  const focusNewPanel = useRef(false);
  useEffect(() => {
    if (!item || !focusNewPanel.current) return;
    const panels = rootRef.current?.querySelectorAll(':scope > div');
    const first =
      panels?.[panels.length - 1]?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (!first) return;
    focusNewPanel.current = false;
    first.focus();
  }, [
    item,
    activeSubmenu,
    activeNestedSubmenu,
    activeTierGroup,
    otherTierOptions.length,
    upgradeOptions.length,
  ]);

  const menuPos = useMemo(() => {
    const margin = 8;
    const menuHeight = panelHeight(7);
    const maxX = typeof window !== 'undefined' ? window.innerWidth - MENU_WIDTH - margin : x;
    const maxY = typeof window !== 'undefined' ? window.innerHeight - menuHeight - margin : y;
    return {
      left: Math.max(margin, Math.min(x, maxX)),
      top: Math.max(margin, Math.min(y, maxY)),
    };
  }, [x, y]);

  const groupedTierOptions = useMemo(() => {
    const groups: Record<string, UpgradeOption[]> = {};
    for (const option of otherTierOptions) {
      const group = option.name || 'Other';
      if (!groups[group]) groups[group] = [];
      groups[group].push(option);
    }
    for (const key of Object.keys(groups)) {
      groups[key].sort((a, b) => a.level - b.level || a.itemLevel - b.itemLevel);
    }
    return groups;
  }, [otherTierOptions]);
  const tierGroupNames = useMemo(() => Object.keys(groupedTierOptions), [groupedTierOptions]);

  if (!item) return null;

  const wishlist = isWishlist(item);
  const canMarkOrigin = item.origin !== 'equipped';
  const canUpgrade = !!item.upgrade;
  const canCatalyst = !!item.can_catalyst;
  const boostApplied = Boolean(boost && hasBoostMarker(item, boost));

  const openUpgradeSubmenu = async () => {
    setActiveSubmenu('upgrade');
    if (!canUpgrade || upgradeLoadedForUid === item.uid) return;
    await onLoadUpgradeOptions(item);
    setUpgradeLoadedForUid(item.uid);
  };
  const openTierSubmenu = async () => {
    setActiveSubmenu('tier');
    setActiveNestedSubmenu(null);
    await onLoadOtherTierOptions();
  };

  const closeSubmenus = () => {
    setActiveSubmenu(null);
    setActiveNestedSubmenu(null);
    setActiveTierGroup(null);
  };

  // Plain functions, not components: a component made here would redraw and lose focus.
  const renderAction = ({
    label,
    onClick,
    disabled,
    onHover,
  }: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    onHover?: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onMouseEnter={onHover}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onClick();
        onClose();
      }}
      className={ROW_CLASS}
    >
      {label}
    </button>
  );

  const renderParent = ({
    label,
    submenu,
    onOpen,
    disabled,
  }: {
    label: string;
    submenu: SubmenuKey;
    onOpen?: () => void;
    disabled?: boolean;
  }) => {
    const open = (event: MouseEvent<HTMLButtonElement>) => {
      setSubmenuTop(rowTop(event));
      setActiveSubmenu(submenu);
      if (submenu !== 'tags') setActiveNestedSubmenu(null);
      if (submenu !== 'tier') setActiveTierGroup(null);
      onOpen?.();
    };
    return (
      <button
        type="button"
        disabled={disabled}
        aria-expanded={activeSubmenu === submenu}
        onMouseEnter={open}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          focusNewPanel.current = e.detail === 0;
          open(e);
        }}
        className={`${ROW_CLASS} ${activeSubmenu === submenu ? OPEN_ROW_CLASS : ''}`}
      >
        {label}
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
      </button>
    );
  };

  const upgradePos = getSubmenuPosition(
    menuPos.left,
    submenuTop,
    MENU_WIDTH,
    UPGRADE_WIDTH,
    panelHeight(upgradeOptions.length)
  );
  const tagsPos = getSubmenuPosition(
    menuPos.left,
    submenuTop,
    MENU_WIDTH,
    TAGS_WIDTH,
    panelHeight(2)
  );
  const tierPos = getSubmenuPosition(
    menuPos.left,
    submenuTop,
    MENU_WIDTH,
    TRACK_WIDTH,
    panelHeight(tierGroupNames.length)
  );
  const originPos = getSubmenuPosition(
    tagsPos.left,
    nestedTop,
    TAGS_WIDTH,
    ORIGIN_WIDTH,
    panelHeight(2),
    tagsPos.left > menuPos.left ? 'right' : 'left'
  );
  const tierGroupPos = getSubmenuPosition(
    tierPos.left,
    nestedTop,
    TRACK_WIDTH,
    LEVEL_WIDTH,
    panelHeight(activeTierGroup ? (groupedTierOptions[activeTierGroup]?.length ?? 1) : 1),
    tierPos.left > menuPos.left ? 'right' : 'left'
  );
  const isCurrentOption = (option: UpgradeOption) => item.bonus_ids.includes(option.bonus_id);

  return (
    <div
      ref={rootRef}
      className="pointer-events-none fixed inset-0 z-[120]"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        role="group"
        tabIndex={-1}
        aria-label={`Item actions: ${item.name}`}
        className={`${PANEL_CLASS} outline-none`}
        style={{ ...menuPos, width: MENU_WIDTH }}
      >
        {renderParent({
          label: 'Upgrade iLvl',
          submenu: 'upgrade',
          onOpen: openUpgradeSubmenu,
          disabled: !canUpgrade,
        })}
        {renderParent({ label: 'Set track / iLvl', submenu: 'tier', onOpen: openTierSubmenu })}
        {!globalAffixesEnabled &&
          canAddEnchant &&
          renderAction({
            label: 'Choose enchant',
            onHover: closeSubmenus,
            onClick: () => onOptimize(item),
          })}
        {!globalAffixesEnabled &&
          canAddGem &&
          renderAction({
            label: 'Choose gem',
            onHover: closeSubmenus,
            onClick: () => onOptimize(item),
          })}
        {renderParent({ label: 'Source and tags', submenu: 'tags' })}
        {canCatalyst &&
          renderAction({
            label: 'Convert to Catalyst',
            onHover: closeSubmenus,
            onClick: () => onCatalystConvert(item),
          })}
        {boost &&
          renderAction({
            label: `${boostApplied ? 'Remove' : 'Apply'} ${boost.item_name}`,
            onHover: closeSubmenus,
            onClick: () => onSetBoost(item, !boostApplied),
          })}
      </div>

      {activeSubmenu === 'upgrade' && (
        <div
          className={PANEL_CLASS}
          style={{ ...upgradePos, width: UPGRADE_WIDTH, maxWidth: 'calc(100vw - 1rem)' }}
        >
          {loadingUpgrades ? (
            <div className="px-1.5 py-1.5 text-zinc-400">Loading levels...</div>
          ) : upgradeOptions.length === 0 ? (
            <div className="px-1.5 py-1.5 text-zinc-400">No upgrade paths found</div>
          ) : (
            upgradeOptions.map((opt) => {
              const isCurrent = isCurrentOption(opt);
              const costEntries = Object.entries(opt.costs || {}).filter(
                ([, amount]) => amount > 0
              );
              return (
                <button
                  key={opt.bonus_id}
                  type="button"
                  disabled={isCurrent}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (isCurrent) return;
                    onUpgradeSelect(item, opt);
                    onClose();
                  }}
                  aria-current={isCurrent}
                  className={ROW_CLASS}
                >
                  <span className="min-w-0 flex-1 truncate">{opt.fullName}</span>
                  {isCurrent ? (
                    <span className="text-2xs shrink-0">Current</span>
                  ) : costEntries.length === 0 ? (
                    <span
                      className={`text-2xs shrink-0 ${
                        opt.discounted ? 'text-emerald-400' : 'text-zinc-400'
                      }`}
                    >
                      {opt.discounted ? 'Free, discounted' : 'Cost unavailable'}
                    </span>
                  ) : (
                    <span className="text-2xs text-gold/80 flex shrink-0 items-center gap-1.5">
                      {costEntries.map(([currencyId, amount]) => {
                        const currency = upgradeCurrencies[currencyId];
                        return (
                          <span
                            key={currencyId}
                            className="flex items-center gap-0.5"
                            title={currency?.name || currencyId}
                          >
                            <WowIcon
                              icon={currency?.icon || 'inv_misc_questionmark'}
                              alt=""
                              className="h-3.5 w-3.5 rounded-sm opacity-80"
                            />
                            <span className="tabular-nums">{amount}</span>
                          </span>
                        );
                      })}
                      {opt.discounted && (
                        <span className="text-2xs text-emerald-400">discounted</span>
                      )}
                    </span>
                  )}
                  <ItemLevel value={opt.itemLevel} />
                </button>
              );
            })
          )}
        </div>
      )}

      {activeSubmenu === 'tier' && (
        <div className={PANEL_CLASS} style={{ ...tierPos, width: TRACK_WIDTH }}>
          {loadingOtherTierOptions ? (
            <div className="px-1.5 py-1.5 text-zinc-400">Loading tracks...</div>
          ) : otherTierOptions.length === 0 ? (
            <div className="px-1.5 py-1.5 text-zinc-400">No tracks found</div>
          ) : (
            tierGroupNames.map((groupName) => {
              const open = (event: MouseEvent<HTMLButtonElement>) => {
                setNestedTop(rowTop(event));
                setActiveTierGroup(groupName);
              };
              return (
                <button
                  key={groupName}
                  type="button"
                  aria-current={groupedTierOptions[groupName].some(isCurrentOption)}
                  aria-expanded={activeTierGroup === groupName}
                  onMouseEnter={open}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    focusNewPanel.current = e.detail === 0;
                    open(e);
                  }}
                  className={`${ROW_CLASS} ${activeTierGroup === groupName ? OPEN_ROW_CLASS : ''}`}
                >
                  <span className="truncate">{groupName}</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
                </button>
              );
            })
          )}
        </div>
      )}

      {activeSubmenu === 'tier' && activeTierGroup && groupedTierOptions[activeTierGroup] && (
        <div className={PANEL_CLASS} style={{ ...tierGroupPos, width: LEVEL_WIDTH }}>
          {groupedTierOptions[activeTierGroup].map((opt) => (
            <button
              key={opt.bonus_id}
              type="button"
              aria-current={isCurrentOption(opt)}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onApplyOtherTier(item, opt);
                onClose();
              }}
              className={ROW_CLASS}
            >
              <span className="truncate">
                {activeTierGroup} {opt.level}/{opt.max}
              </span>
              <ItemLevel value={opt.itemLevel} />
            </button>
          ))}
        </div>
      )}

      {activeSubmenu === 'tags' && (
        <div className={PANEL_CLASS} style={{ ...tagsPos, width: TAGS_WIDTH }}>
          <button
            type="button"
            disabled={!canMarkOrigin}
            aria-expanded={activeNestedSubmenu === 'origin'}
            onMouseEnter={(e) => {
              setNestedTop(rowTop(e));
              setActiveNestedSubmenu('origin');
            }}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              focusNewPanel.current = e.detail === 0;
              setNestedTop(rowTop(e));
              setActiveNestedSubmenu('origin');
            }}
            className={`${ROW_CLASS} ${activeNestedSubmenu === 'origin' ? OPEN_ROW_CLASS : ''}`}
          >
            Set origin
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
          </button>
          {renderAction({
            label: wishlist ? 'Remove from wishlist' : 'Mark as wishlist',
            onHover: () => setActiveNestedSubmenu(null),
            onClick: () => onSetWishlist(item, !wishlist),
          })}
        </div>
      )}

      {activeSubmenu === 'tags' && activeNestedSubmenu === 'origin' && (
        <div className={PANEL_CLASS} style={{ ...originPos, width: ORIGIN_WIDTH }}>
          {(['vault', 'bags'] as const).map((origin) => (
            <button
              key={origin}
              type="button"
              disabled={!canMarkOrigin || item.origin === origin}
              aria-current={item.origin === origin}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onSetOrigin(item, origin);
                onClose();
              }}
              className={ROW_CLASS}
            >
              {origin === 'vault' ? 'Vault' : 'Bags'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResolvedItem } from '../../lib/types';
import { getIconUrl } from '../../lib/useItemInfo';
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

type SubmenuKey = 'upgrade' | 'tier' | 'enchant' | 'gem' | 'tags' | null;
type NestedSubmenuKey = 'origin' | null;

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
  parentTop: number,
  parentWidth: number,
  anchorOffsetTop: number,
  panelWidth: number,
  panelHeight: number,
  preferredSide: 'auto' | 'left' | 'right' = 'auto'
): { left: number; top: number } {
  const margin = 8;
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1920;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 1080;

  const canOpenRight = parentLeft + parentWidth + 8 + panelWidth <= viewportW - margin;
  const canOpenLeft = parentLeft - panelWidth - 8 >= margin;

  let openRight: boolean;
  if (preferredSide === 'right') {
    openRight = canOpenRight || !canOpenLeft;
  } else if (preferredSide === 'left') {
    openRight = !(canOpenLeft || !canOpenRight);
  } else {
    openRight = canOpenRight || !canOpenLeft;
  }

  const left = openRight
    ? clamp(parentLeft + parentWidth + 8, margin, viewportW - panelWidth - margin)
    : clamp(parentLeft - panelWidth - 8, margin, viewportW - panelWidth - margin);
  const top = clamp(parentTop + anchorOffsetTop, margin, viewportH - panelHeight - margin);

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
  const [hoveredActionKey, setHoveredActionKey] = useState<string | null>(null);

  useDismissOnOutside(rootRef, !!item, onClose);

  useEffect(() => {
    if (!item) return;
    setActiveSubmenu(null);
    setActiveNestedSubmenu(null);
    setActiveTierGroup(null);
    setUpgradeLoadedForUid(null);
    setHoveredActionKey(null);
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
    rootRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      if (document.activeElement === document.body) opener?.focus();
    };
  }, [item]);

  // Opening a submenu redraws the buttons, which drops focus. Move it to the newest panel.
  useEffect(() => {
    if (!item || document.activeElement !== document.body) return;
    const panels = rootRef.current?.querySelectorAll(':scope > div');
    const panel = panels?.[panels.length - 1];
    panel?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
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
    const menuWidth = 240;
    const menuHeight = 300;
    const maxX = typeof window !== 'undefined' ? window.innerWidth - menuWidth - margin : x;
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

  const Action = ({
    actionKey,
    label,
    onClick,
    danger,
    disabled,
    onHover,
  }: {
    actionKey: string;
    label: string;
    onClick: () => void;
    danger?: boolean;
    disabled?: boolean;
    onHover?: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onMouseEnter={() => {
        setHoveredActionKey(actionKey);
        onHover?.();
      }}
      onMouseLeave={() => {
        setHoveredActionKey((current) => (current === actionKey ? null : current));
      }}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (disabled) return;
        onClick();
      }}
      className={`w-full px-3 py-2 text-left text-xs transition-colors ${
        disabled
          ? 'cursor-not-allowed text-zinc-400'
          : danger
            ? hoveredActionKey === actionKey
              ? 'bg-rose-500/10 text-rose-300'
              : 'text-rose-300 hover:bg-rose-500/10'
            : hoveredActionKey === actionKey
              ? 'bg-white/[0.07] text-zinc-100'
              : 'text-zinc-200 hover:bg-white/[0.07]'
      }`}
    >
      {label}
    </button>
  );

  const ParentAction = ({
    label,
    submenu,
    onOpen,
    disabled,
  }: {
    label: string;
    submenu: SubmenuKey;
    onOpen?: () => void;
    disabled?: boolean;
  }) => (
    (() => {
      const isActive = activeSubmenu === submenu;
      const actionKey = `submenu:${submenu}`;
      return (
        <button
          type="button"
          disabled={disabled}
          onMouseEnter={() => {
            if (disabled) return;
            setHoveredActionKey(actionKey);
            setActiveSubmenu(submenu);
            if (submenu !== 'tags') setActiveNestedSubmenu(null);
            if (submenu !== 'tier') setActiveTierGroup(null);
            onOpen?.();
          }}
          onMouseLeave={() => {
            setHoveredActionKey((current) => (current === actionKey ? null : current));
          }}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (disabled) return;
            setActiveSubmenu(submenu);
            if (submenu !== 'tags') setActiveNestedSubmenu(null);
            if (submenu !== 'tier') setActiveTierGroup(null);
            onOpen?.();
          }}
          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs ${
            disabled
              ? 'cursor-not-allowed text-zinc-400'
              : isActive
                ? 'bg-white/[0.07] text-zinc-100'
                : hoveredActionKey === actionKey
                  ? 'bg-white/[0.07] text-zinc-100'
                : 'text-zinc-200 hover:bg-white/[0.07]'
          }`}
        >
          <span>{label}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
        </button>
      );
    })()
  );

  const mainWidth = 240;
  const itemRow = 32;
  const upgradePos = getSubmenuPosition(
    menuPos.left,
    menuPos.top,
    mainWidth,
    itemRow * 1,
    370,
    320
  );
  const enchantPos = getSubmenuPosition(
    menuPos.left,
    menuPos.top,
    mainWidth,
    itemRow * 3,
    220,
    80
  );
  const gemPos = getSubmenuPosition(
    menuPos.left,
    menuPos.top,
    mainWidth,
    itemRow * 4,
    220,
    80
  );
  const tagsPos = getSubmenuPosition(
    menuPos.left,
    menuPos.top,
    mainWidth,
    itemRow * 5,
    240,
    120
  );
  const tierPos = getSubmenuPosition(menuPos.left, menuPos.top, mainWidth, itemRow * 2, 280, 360);
  const tagsOpensRight = tagsPos.left > menuPos.left;
  const originPos = getSubmenuPosition(
    tagsPos.left,
    tagsPos.top,
    240,
    28,
    200,
    96,
    tagsOpensRight ? 'right' : 'left'
  );
  const tierGroupPos = getSubmenuPosition(
    tierPos.left,
    tierPos.top,
    280,
    0,
    280,
    360,
    tierPos.left > menuPos.left ? 'right' : 'left'
  );

  return (
    <div ref={rootRef} className="fixed inset-0 z-[120] pointer-events-none">
      <div
        className="fixed min-w-[240px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
        style={{ left: menuPos.left, top: menuPos.top }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="border-b border-border/60 bg-white/[0.02] px-3 py-2.5 text-2xs font-semibold text-zinc-400">
          Item actions
        </div>

        <ParentAction
          label="Upgrade iLvl"
          submenu="upgrade"
          onOpen={openUpgradeSubmenu}
          disabled={!canUpgrade}
        />
        <ParentAction label="Set Tier / iLvl" submenu="tier" onOpen={openTierSubmenu} />
        {!globalAffixesEnabled && canAddEnchant && <ParentAction label="Add Enchant" submenu="enchant" />}
        {!globalAffixesEnabled && canAddGem && <ParentAction label="Add Gem" submenu="gem" />}
        <ParentAction label="Source & Tags" submenu="tags" />

        {canCatalyst && (
          <Action
            actionKey="convert-catalyst"
            label="Convert To Catalyst"
            onHover={() => {
              setActiveSubmenu(null);
              setActiveNestedSubmenu(null);
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onCatalystConvert(item);
              onClose();
            }}
          />
        )}
        {boost && (
          <Action
            actionKey="boost"
            label={`${boostApplied ? 'Remove' : 'Apply'} ${boost.item_name}`}
            onHover={() => {
              setActiveSubmenu(null);
              setActiveNestedSubmenu(null);
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onSetBoost(item, !boostApplied);
              onClose();
            }}
          />
        )}
        <Action
          actionKey="close"
          label="Close"
          onHover={() => {
            setActiveSubmenu(null);
            setActiveNestedSubmenu(null);
            setActiveTierGroup(null);
          }}
          onClick={onClose}
        />
      </div>

      {activeSubmenu === 'upgrade' && (
        <div
          className="fixed z-[121] min-w-[370px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: upgradePos.left, top: upgradePos.top }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {loadingUpgrades ? (
            <div className="px-3 py-2 text-xs italic text-zinc-400">Loading options...</div>
          ) : upgradeOptions.length === 0 ? (
            <div className="px-3 py-2 text-xs italic text-zinc-400">No upgrade paths found</div>
          ) : (
            upgradeOptions.map((opt) => {
              const isCurrent = item.bonus_ids.includes(opt.bonus_id);
              const costEntries = Object.entries(opt.costs || {}).filter(([, amount]) => amount > 0);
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
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs ${
                    isCurrent
                      ? 'cursor-default bg-white/5 text-zinc-400'
                      : 'text-zinc-200 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{opt.fullName}</span>
                  {isCurrent ? (
                    <span className="shrink-0 text-2xs text-zinc-400">
                      Current
                    </span>
                  ) : costEntries.length === 0 ? (
                    <span
                      className={`shrink-0 text-2xs ${
                        opt.discounted ? 'text-emerald-400' : 'text-zinc-400'
                      }`}
                    >
                      {opt.discounted ? 'Free, discounted' : 'Cost unavailable'}
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5 text-2xs text-gold/80">
                      {costEntries.map(([currencyId, amount]) => {
                        const currency = upgradeCurrencies[currencyId];
                        return (
                          <span
                            key={currencyId}
                            className="flex items-center gap-0.5"
                            title={currency?.name || currencyId}
                          >
                            <img
                              src={getIconUrl(currency?.icon || 'inv_misc_questionmark')}
                              alt=""
                              className="h-3.5 w-3.5 rounded-sm opacity-80"
                            />
                            <span className="tabular-nums">{amount}</span>
                          </span>
                        );
                      })}
                      {opt.discounted && (
                        <span className="text-2xs text-emerald-400">
                          discounted
                        </span>
                      )}
                    </span>
                  )}
                  <span className="shrink-0 text-2xs tabular-nums">{opt.itemLevel}</span>
                </button>
              );
            })
          )}
        </div>
      )}

      {activeSubmenu === 'tier' && (
        <div
          className="fixed z-[121] min-w-[280px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: tierPos.left, top: tierPos.top }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onMouseEnter={() => {
            setActiveSubmenu('tier');
            setActiveNestedSubmenu(null);
          }}
        >
          {loadingOtherTierOptions ? (
            <div className="px-3 py-2 text-xs italic text-zinc-400">Loading tier options...</div>
          ) : otherTierOptions.length === 0 ? (
            <div className="px-3 py-2 text-xs italic text-zinc-400">No tier options found</div>
          ) : (
            <div className="max-h-[360px] overflow-y-auto">
              {tierGroupNames.map((groupName) => (
                <button
                  key={`tier-group-${groupName}`}
                  type="button"
                  onMouseEnter={() => {
                    setActiveSubmenu('tier');
                    setActiveTierGroup(groupName);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setActiveSubmenu('tier');
                    setActiveTierGroup(groupName);
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs ${
                    activeTierGroup === groupName
                      ? 'bg-white/[0.07] text-zinc-100'
                      : 'text-zinc-200 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="truncate">{groupName}</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeSubmenu === 'tier' && activeTierGroup && groupedTierOptions[activeTierGroup] && (
        <div
          className="fixed z-[122] min-w-[280px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: tierGroupPos.left, top: tierGroupPos.top }}
          onMouseEnter={() => {
            setActiveSubmenu('tier');
          }}
        >
          <div className="border-b border-border/60 px-3 py-2 text-2xs text-zinc-400">
            {activeTierGroup}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {groupedTierOptions[activeTierGroup].map((opt) => (
              <button
                key={`tier-option-${opt.bonus_id}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onApplyOtherTier(item, opt);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs text-zinc-200 hover:bg-white/[0.07]"
              >
                <span className="truncate">
                  {opt.level}/{opt.max}
                </span>
                <span className="shrink-0 text-2xs tabular-nums">{opt.itemLevel}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {canAddEnchant && activeSubmenu === 'enchant' && (
        <div
          className="fixed z-[121] min-w-[220px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: enchantPos.left, top: enchantPos.top }}
        >
          <Action
            actionKey="choose-enchant"
            label="Choose Enchant..."
            onHover={() => {
              setActiveSubmenu('enchant');
              setActiveNestedSubmenu(null);
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onOptimize(item);
              onClose();
            }}
          />
        </div>
      )}

      {canAddGem && activeSubmenu === 'gem' && (
        <div
          className="fixed z-[121] min-w-[220px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: gemPos.left, top: gemPos.top }}
        >
          <Action
            actionKey="choose-gem"
            label="Choose Gem..."
            onHover={() => {
              setActiveSubmenu('gem');
              setActiveNestedSubmenu(null);
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onOptimize(item);
              onClose();
            }}
          />
        </div>
      )}

      {activeSubmenu === 'tags' && (
        <div
          className="fixed z-[121] min-w-[240px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: tagsPos.left, top: tagsPos.top }}
          onMouseEnter={() => setActiveSubmenu('tags')}
        >
          <button
            type="button"
            disabled={!canMarkOrigin}
            onMouseEnter={() => {
              if (!canMarkOrigin) return;
              setActiveSubmenu('tags');
              setActiveNestedSubmenu('origin');
            }}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (!canMarkOrigin) return;
              setActiveSubmenu('tags');
              setActiveNestedSubmenu('origin');
            }}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
              !canMarkOrigin
                ? 'cursor-not-allowed text-zinc-400'
                : 'text-zinc-200 hover:bg-white/[0.07]'
            }`}
          >
            <span>Set Origin</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" strokeWidth={2} />
          </button>
          <Action
            actionKey="wishlist"
            label={wishlist ? 'Unmark Wishlist' : 'Mark As Wishlist'}
            onHover={() => {
              setActiveSubmenu('tags');
              setActiveNestedSubmenu(null);
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onSetWishlist(item, !wishlist);
              onClose();
            }}
          />
        </div>
      )}

      {activeSubmenu === 'tags' && activeNestedSubmenu === 'origin' && (
        <div
          className="fixed z-[122] min-w-[200px] pointer-events-auto rounded-lg border border-border bg-surface py-1 shadow-2xl"
          style={{ left: originPos.left, top: originPos.top }}
          onMouseEnter={() => {
            setActiveSubmenu('tags');
            setActiveNestedSubmenu('origin');
          }}
        >
          <Action
            actionKey="mark-vault"
            label="Mark As Vault"
            disabled={!canMarkOrigin || item.origin === 'vault'}
            onHover={() => {
              setActiveSubmenu('tags');
              setActiveNestedSubmenu('origin');
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onSetOrigin(item, 'vault');
              onClose();
            }}
          />
          <Action
            actionKey="mark-bags"
            label="Mark As Bags"
            disabled={!canMarkOrigin || item.origin === 'bags'}
            onHover={() => {
              setActiveSubmenu('tags');
              setActiveNestedSubmenu('origin');
              setActiveTierGroup(null);
            }}
            onClick={() => {
              onSetOrigin(item, 'bags');
              onClose();
            }}
          />
        </div>
      )}
    </div>
  );
}

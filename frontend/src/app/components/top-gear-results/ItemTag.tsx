import type { EnchantInfo, GemInfo, ItemInfo } from '../../lib/useItemInfo';
import { getWowheadData, getWowheadUrl, QUALITY_COLORS } from '../../lib/useItemInfo';
import type { ResultItem } from '../../lib/types';
import { SLOT_LABELS } from '../../lib/types';
import { getItemExtraEffects, useItemExtraEffects } from '../../lib/itemExtraEffect';
import ItemBadge from '../shared/ItemBadge';
import ItemFactBadges from '../shared/ItemFactBadges';
import WowIcon from '../shared/WowIcon';
import type { Instance } from '../../drop-finder/types';
import { visibleSourceTagLinks } from '../../lib/source-navigation';
import { boostWowheadUrl, findAppliedBoost } from '../../lib/itemBoosts';
import { useItemBoosts } from '../../lib/useGameContext';
import { ITEM_BOOST_BADGE_CLASS } from '../shared/itemBadgeClasses';

interface ItemTagProps {
  item: ResultItem;
  info?: ItemInfo;
  enchant?: EnchantInfo;
  gem?: GemInfo;
  ilevel?: number;
  /** Compared with the item you wear in that slot. */
  ilevelChange?: number;
  tierText?: string;
  ilevelTooltip?: string;
  gemChanged?: boolean;
  enchantChanged?: boolean;
  sourceInstances?: Instance[];
  hideDungeonBosses?: boolean;
}

export default function ItemTag({
  item,
  info,
  enchant,
  gem,
  ilevel = 0,
  ilevelChange = 0,
  tierText,
  ilevelTooltip,
  gemChanged = false,
  enchantChanged = false,
  sourceInstances = [],
  hideDungeonBosses = false,
}: ItemTagProps) {
  const boost = findAppliedBoost(item, useItemBoosts());

  const qc = info ? QUALITY_COLORS[info.quality] || '#fff' : '#fff';
  const name = info?.name || item.name || `Item ${item.item_id}`;
  const icon = info?.icon || 'inv_misc_questionmark';
  const kept = item.is_kept;
  const whData =
    item.item_id > 0
      ? getWowheadData(item.bonus_ids, item.ilevel, item.enchant_id, item.gem_id)
      : undefined;

  const slotName = SLOT_LABELS[item.slot] || item.slot;
  const sourceTags = visibleSourceTagLinks(item, sourceInstances, hideDungeonBosses);

  const enchantItemId = enchant?.item_id || 0;
  const enchantId = enchant?.enchant_id || item.enchant_id || 0;
  const enchantTooltipData =
    enchantItemId > 0 ? `item=${enchantItemId}` : enchantId > 0 ? `spell=${enchantId}` : undefined;
  const enchantHref =
    enchantItemId > 0
      ? getWowheadUrl(enchantItemId)
      : enchantId > 0
        ? `https://www.wowhead.com/spell=${enchantId}`
        : undefined;

  const gemId = gem?.gem_id || item.gem_id || 0;
  const gemTooltipData = gemId > 0 ? `item=${gemId}` : undefined;
  const gemHref = gemId > 0 ? getWowheadUrl(gemId) : undefined;
  const extraEffectsByKey = useItemExtraEffects([
    { item_id: item.item_id, bonus_ids: item.bonus_ids },
  ]);
  const extraEffects = getItemExtraEffects(
    {
      item_id: item.item_id,
      bonus_ids: item.bonus_ids,
      simc_string: item.simc_string,
      source_type: item.source_type,
      tag: item.tag,
      extra_effects: info?.extra_effects || item.extra_effects,
    },
    extraEffectsByKey
  );

  // On a line of their own, so the lines hold the same things in every row.
  const hasExtras = !!(gem?.icon || enchant?.icon || boost || extraEffects.length > 0);

  return (
    <div
      className={`flex w-full min-w-0 items-start gap-3 px-0.5 py-1 ${kept ? 'opacity-40' : ''}`}
    >
      <a
        href={item.item_id > 0 ? getWowheadUrl(item.item_id) : undefined}
        data-wowhead={whData}
        className="mt-0.5 h-10 w-10 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10"
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.preventDefault()}
      >
        <WowIcon
          icon={icon}
          alt=""
          width={40}
          height={40}
          className="h-full w-full"
          loading="lazy"
        />
      </a>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className="min-w-0 whitespace-normal break-words text-base leading-tight"
            style={{ color: qc }}
          >
            {name}
          </span>
          <span className="shrink-0 text-sm text-zinc-300">{slotName}</span>
        </div>
        <ItemFactBadges
          ilevel={ilevel}
          ilevelChange={ilevelChange}
          ilevelTooltip={ilevelTooltip}
          track={tierText}
          sourceTags={sourceTags}
          upgradeLevels={item.upgrade_levels}
          fromVault={item.origin === 'vault'}
        />
        {hasExtras && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {gem?.icon && (
              <ItemBadge
                text={gem.name || 'Gem'}
                variant="gem"
                icon={gem.icon}
                href={gemHref}
                wowheadData={gemTooltipData}
                title={gem.name || 'Gem'}
                className={
                  gemChanged
                    ? 'bg-sky-500/22 border-sky-300/80 text-sky-100 ring-1 ring-sky-300/60'
                    : 'border-sky-400/45 bg-sky-500/10 text-sky-200/90'
                }
                iconSize={14}
              />
            )}

            {enchant?.icon && (
              <ItemBadge
                text={enchant.name || 'Enchant'}
                variant="enchant"
                icon={enchant.icon}
                href={enchantHref}
                wowheadData={enchantTooltipData}
                title={enchant.name || 'Enchant'}
                className={
                  enchantChanged
                    ? 'bg-emerald-500/22 border-emerald-300/80 text-emerald-100 ring-1 ring-emerald-300/60'
                    : 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200/90'
                }
                iconSize={14}
              />
            )}

            {boost && (
              <ItemBadge
                text={boost.item_name}
                variant="mod"
                icon={boost.item_icon}
                href={boostWowheadUrl(boost)}
                wowheadData={`item=${boost.item_id}`}
                className={ITEM_BOOST_BADGE_CLASS}
                iconSize={14}
              />
            )}
            {extraEffects.map((effect) => (
              <ItemBadge
                key={`extra:${item.uid}:${effect}`}
                text={effect}
                variant="mod"
                className="border-cyan-300/45 bg-cyan-500/10 text-cyan-200/95"
                iconSize={14}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

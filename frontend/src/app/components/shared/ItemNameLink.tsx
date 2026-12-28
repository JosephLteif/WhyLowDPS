import type { ResultItem } from '../../lib/types';
import {
  getWowheadData,
  getWowheadUrl,
  type ItemInfo,
  QUALITY_COLORS,
} from '../../lib/useItemInfo';

interface ItemNameLinkProps {
  item: ResultItem;
  info?: ItemInfo;
}

/** An item name in its quality colour. Hover shows the item's stats, and a click opens Wowhead. */
export default function ItemNameLink({ item, info }: ItemNameLinkProps) {
  return (
    <a
      href={getWowheadUrl(item.item_id)}
      data-wowhead={getWowheadData(item.bonus_ids, item.ilevel, item.enchant_id, item.gem_id)}
      target="_blank"
      rel="noopener noreferrer"
      className="underline-offset-4 hover:underline focus-visible:underline"
      style={{ color: QUALITY_COLORS[info?.quality ?? item.quality] || '#ffffff' }}
    >
      {info?.name || item.name || `Item ${item.item_id}`}
    </a>
  );
}

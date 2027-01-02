import type { ResultItem } from '../../lib/types';
import type { Trinket } from '../../lib/trinket-results';
import { getWowheadData, type ItemInfo, QUALITY_COLORS } from '../../lib/useItemInfo';
import ItemNameLink from '../shared/ItemNameLink';
import WowheadHover from '../shared/WowheadHover';

/** A trinket name in its quality colour, or as a link to Wowhead. */
export default function TrinketName({
  trinket,
  info,
  link = false,
  showLevel = false,
}: {
  trinket: Trinket;
  info?: ItemInfo;
  link?: boolean;
  /** Adds the item level, to tell it from the one you wear. */
  showLevel?: boolean;
}) {
  // Trinket sims do not store the quality, and nearly all of these trinkets are epic.
  const quality = info?.quality ?? (Number(trinket.raw.quality) || 4);
  if (link && trinket.itemId > 0) {
    const item = {
      ...trinket.raw,
      item_id: trinket.itemId,
      bonus_ids: trinket.bonusIds,
      name: trinket.name,
      quality,
    } as unknown as ResultItem;
    return (
      <>
        <ItemNameLink item={item} info={info} />
        {showLevel && ` (${trinket.ilevel})`}
      </>
    );
  }
  return (
    <WowheadHover id={trinket.itemId} data={getWowheadData(trinket.bonusIds, trinket.ilevel)}>
      <span style={{ color: QUALITY_COLORS[quality] || '#ffffff' }}>
        {info?.name || trinket.name}
        {showLevel && ` (${trinket.ilevel})`}
      </span>
    </WowheadHover>
  );
}

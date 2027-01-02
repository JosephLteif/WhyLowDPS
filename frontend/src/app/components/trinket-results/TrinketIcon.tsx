import type { Trinket } from '../../lib/trinket-results';
import { getWowheadData, type ItemInfo } from '../../lib/useItemInfo';
import WowheadHover from '../shared/WowheadHover';
import WowIcon from '../shared/WowIcon';

export default function TrinketIcon({
  trinket,
  info,
  className,
}: {
  trinket: Trinket;
  info?: ItemInfo;
  className: string;
}) {
  return (
    <WowheadHover
      // The name is always next to it.
      decorative
      id={trinket.itemId}
      data={getWowheadData(trinket.bonusIds, trinket.ilevel)}
      className="shrink-0"
    >
      <WowIcon icon={info?.icon} className={`border-border-light border ${className}`} />
    </WowheadHover>
  );
}

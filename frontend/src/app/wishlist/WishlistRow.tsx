import { Trash2 } from 'lucide-react';
import type { Instance } from '../drop-finder/types';
import ItemFactBadges from '../components/shared/ItemFactBadges';
import WowIcon from '../components/shared/WowIcon';
import type { RoadmapStatusResult } from '../lib/roadmap';
import { type SourceTagLink, visibleSourceTagLinks } from '../lib/source-navigation';
import { getWowheadData, getWowheadUrl, type ItemInfo, QUALITY_COLORS } from '../lib/useItemInfo';
import { getWishlistItemLevel, type WishlistItem } from '../lib/wishlist';

interface WishlistRowProps {
  entry: WishlistItem;
  status: RoadmapStatusResult;
  itemInfo?: ItemInfo;
  instances: Instance[];
  /** Left out when the heading above already names the slot. */
  slotName?: string;
  /** The heading above already names the dungeon or raid. */
  hidePlace?: boolean;
  onToggle: (completed: boolean) => void;
  onRemove: () => void;
}

export default function WishlistRow({
  entry,
  status,
  itemInfo,
  instances,
  slotName,
  hidePlace = false,
  onToggle,
  onRemove,
}: WishlistRowProps) {
  const name = itemInfo?.name || entry.name;
  const ilevel = getWishlistItemLevel(entry);
  const isUpgrade = entry.roadmap_source === 'owned-upgrade';
  const ownedIlevel = isUpgrade ? Number(status.ownedItem?.ilevel || 0) : 0;
  const complete = status.status === 'complete';
  // Items found in your gear are complete on their own, so there is nothing to uncheck.
  const foundInGear = complete && !entry.roadmap_completed;
  const bonusIds =
    entry.bonus_ids || (entry.wishlist_bonus_id ? [entry.wishlist_bonus_id] : undefined);
  const wowheadExtra = getWowheadData(bonusIds, ilevel);
  const sourceTags: SourceTagLink[] = isUpgrade
    ? [{ text: 'Crest upgrade', path: '/upgrade-compare' }]
    : visibleSourceTagLinks(entry, instances).filter(
        (tag) => !hidePlace || tag.text !== entry.instance_name?.trim()
      );

  return (
    <li className="flex items-center gap-4 px-4 py-2.5 transition-colors hover:bg-white/[0.05]">
      <input
        type="checkbox"
        checked={complete}
        disabled={foundInGear}
        onChange={(event) => onToggle(event.target.checked)}
        title={foundInGear ? 'Already in your gear' : undefined}
        aria-label={`${name} is complete`}
      />
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <WowIcon
          icon={itemInfo?.icon || entry.icon}
          alt=""
          width={40}
          height={40}
          className="mt-0.5 h-10 w-10 shrink-0 rounded-md ring-1 ring-white/10"
          loading="lazy"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <a
              href={getWowheadUrl(entry.item_id)}
              data-wowhead={`item=${entry.item_id}${wowheadExtra ? `&${wowheadExtra}` : ''}`}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 text-base leading-tight break-words hover:underline"
              style={{ color: itemInfo ? QUALITY_COLORS[itemInfo.quality] || '#fff' : '#fff' }}
            >
              {name}
            </a>
            {slotName && <span className="shrink-0 text-sm text-zinc-300">{slotName}</span>}
          </div>
          <ItemFactBadges
            ilevel={ilevel}
            ilevelChange={ownedIlevel > 0 ? ilevel - ownedIlevel : 0}
            sourceTags={sourceTags}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-red-400/30 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20 hover:text-red-200 focus-visible:ring-2 focus-visible:ring-red-300/60 focus-visible:outline-none"
        title="Remove from wishlist"
        aria-label={`Remove ${name} from wishlist`}
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </li>
  );
}

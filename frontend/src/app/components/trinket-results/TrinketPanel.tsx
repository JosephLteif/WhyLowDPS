'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import type { Instance } from '../../drop-finder/types';
import {
  formatSignedNumber,
  isOtherVersionOfWorn,
  pairKeeps,
  type Trinket,
  type TrinketAnalysis,
  trinketOutcome,
  type TrinketPair,
  type TrinketRow,
} from '../../lib/trinket-results';
import { getInstanceImageSources } from '../../lib/instance-artwork';
import {
  findSourceInstance,
  sourceDetailsPath,
  type SourceNavigationItem,
} from '../../lib/source-navigation';
import type { ItemInfo } from '../../lib/useItemInfo';
import InstanceImage from '../shared/InstanceImage';
import ItemFactBadges from '../shared/ItemFactBadges';
import DpsChangeBar, { buildBarScale, OUTCOME_TEXT } from './DpsChangeBar';
import TrinketIcon from './TrinketIcon';
import TrinketName from './TrinketName';

const PARTNERS_SHOWN = 6;

interface TrinketPanelProps {
  row: TrinketRow;
  /** The pair to open on. Without it, or when it has another trinket, the best partner. */
  startPair?: TrinketPair | null;
  analysis: Pick<TrinketAnalysis, 'equipped' | 'locked'>;
  itemInfo: Record<number, ItemInfo>;
  sources: Record<number, SourceNavigationItem>;
  instances: Instance[];
  isPairSaved: (pair: TrinketPair) => boolean;
  onToggleWishlist: (pair: TrinketPair) => void;
  /** What the last click on the wishlist button did for this pair. */
  wishlistMessage: (pair: TrinketPair) => ReactNode;
}

/** What goes with a trinket, what it replaces and where it drops. Remount it for another trinket. */
export default function TrinketPanel({
  row,
  startPair,
  analysis,
  itemInfo,
  sources,
  instances,
  isPairSaved,
  onToggleWishlist,
  wishlistMessage,
}: TrinketPanelProps) {
  const [partnerKey, setPartnerKey] = useState(
    (row.partners.find(({ pair }) => pair.key === startPair?.key) || row.partners[0]).trinket.key
  );
  const [showAll, setShowAll] = useState(false);
  const { trinket, partners } = row;
  const { equipped, locked } = analysis;
  const { pair } = partners.find((partner) => partner.trinket.key === partnerKey) || partners[0];
  const info = itemInfo[trinket.itemId];
  // The trinket this panel is about comes first.
  const toGet = [trinket, ...pair.trinkets.filter((item) => item.key !== trinket.key)].filter(
    (item) => !item.equipped
  );
  const drops = toGet
    .map((item) => ({ item, source: sources[item.itemId] }))
    .filter((drop) => drop.source);
  const saved = isPairSaved(pair);
  const count = toGet.length > 1 ? 'both ' : '';
  const visiblePartners = showAll ? partners : partners.slice(0, PARTNERS_SHOWN);
  const scale = buildBarScale(visiblePartners.map((partner) => partner.pair.delta));
  const stays = (worn: Trinket) => pairKeeps(pair, worn, locked);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3.5">
        <TrinketIcon trinket={trinket} info={info} className="h-14 w-14 rounded-lg" />
        <div className="min-w-0 space-y-1">
          <h3 className="text-base leading-snug font-semibold">
            <TrinketName trinket={trinket} info={info} link />
          </h3>
          <ItemFactBadges ilevel={trinket.ilevel} track={trinket.track || info?.upgrade} />
        </div>
      </div>

      {locked ? (
        equipped.length > 0 && (
          <div className="border-border border-t pt-4">
            <h4 className="text-sm font-semibold text-zinc-200">Your trinkets</h4>
            <ul className="mt-2.5 space-y-2 text-sm">
              {equipped.map((worn, index) => (
                <li key={`${worn.key}-${index}`} className="flex items-center gap-2.5">
                  <TrinketIcon
                    trinket={worn}
                    info={itemInfo[worn.itemId]}
                    className="h-9 w-9 rounded-md"
                  />
                  <span className="min-w-0">
                    <span className="block text-zinc-100">
                      {itemInfo[worn.itemId]?.name || worn.name}
                      {isOtherVersionOfWorn(trinket, [worn]) && ` (${worn.ilevel})`}
                    </span>
                    <span className="block text-xs text-zinc-400">
                      {stays(worn) ? 'Stays' : 'Would be replaced'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : (
        <div className="border-border border-t pt-4">
          <h4 className="text-sm font-semibold text-zinc-200">Best partners</h4>
          <ul className="-mx-2 mt-1.5 space-y-0.5">
            {visiblePartners.map((partner) => {
              const isSelected = partner.pair.key === pair.key;
              const outcome = trinketOutcome(partner.pair);
              return (
                <li key={partner.trinket.key}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPartnerKey(partner.trinket.key)}
                    className={`focus-visible:ring-gold/60 flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm ring-inset focus-visible:ring-2 focus-visible:outline-none ${
                      isSelected ? 'bg-gold/[0.07] ring-gold/40 ring-1' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <TrinketIcon
                      trinket={partner.trinket}
                      info={itemInfo[partner.trinket.itemId]}
                      className="h-9 w-9 rounded-md"
                    />
                    <span className="min-w-0 flex-1 space-y-1.5">
                      <span className="flex justify-between gap-2">
                        <span className="truncate text-zinc-100">
                          {itemInfo[partner.trinket.itemId]?.name || partner.trinket.name}
                          {isOtherVersionOfWorn(partner.trinket, equipped) &&
                            ` (${partner.trinket.ilevel})`}
                        </span>
                        <span className={`font-semibold tabular-nums ${OUTCOME_TEXT[outcome]}`}>
                          {formatSignedNumber(partner.pair.delta)}
                          {outcome === 'even' && <span className="sr-only"> (about equal)</span>}
                        </span>
                      </span>
                      <DpsChangeBar
                        delta={partner.pair.delta}
                        scale={scale}
                        outcome={outcome}
                        className="h-1.5"
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {partners.length > PARTNERS_SHOWN && (
            <button
              type="button"
              className="btn-sm mt-2 w-full py-2"
              aria-expanded={showAll}
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? 'Show fewer partners' : `Show all ${partners.length} partners`}
            </button>
          )}
        </div>
      )}

      {drops.length > 0 && (
        <div className="border-border border-t pt-4">
          <h4 className="text-sm font-semibold text-zinc-200">
            Where to get {drops.length > 1 ? 'them' : 'it'}
          </h4>
          <ul className="mt-2.5 space-y-2">
            {drops.map(({ item, source }) => {
              // Raids and dungeons have a page in the app. A profession does not.
              const hasPage = /raid|dungeon/i.test(source.source_type || '');
              const instance = hasPage ? findSourceInstance(source, instances) : null;
              const place = (
                <>
                  {hasPage && (
                    <span className="bg-surface-2 relative h-12 w-20 shrink-0 overflow-hidden rounded-md">
                      {instance && (
                        <InstanceImage
                          sources={getInstanceImageSources(instance)}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block font-semibold text-zinc-100 underline-offset-4 group-hover:underline">
                      {source.encounter || source.instance_name}
                    </span>
                    {source.encounter && source.instance_name && (
                      <span className="block text-zinc-300">{source.instance_name}</span>
                    )}
                  </span>
                </>
              );
              return (
                <li key={item.key}>
                  {hasPage ? (
                    <Link
                      href={sourceDetailsPath(source, instances)}
                      className="group flex items-center gap-2.5 text-sm"
                    >
                      {place}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2.5 text-sm">{place}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {toGet.length > 0 && (
        <div>
          <button
            type="button"
            className="btn-sm-accent w-full py-2"
            onClick={() => onToggleWishlist(pair)}
          >
            {saved ? `Remove ${count}from wishlist` : `Add ${count}to wishlist`}
          </button>
          {/* Always here, so screen readers announce the text when it arrives. */}
          <p role="status" className="text-sm text-zinc-300 not-empty:mt-2">
            {wishlistMessage(pair)}
          </p>
        </div>
      )}
    </div>
  );
}

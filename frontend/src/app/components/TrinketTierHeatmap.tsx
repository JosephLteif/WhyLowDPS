'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { DropItem } from '../drop-finder/types';
import type { SourceNavigationItem } from '../lib/source-navigation';
import {
  analyzeTrinketResults,
  isTrinketResult,
  type Trinket,
  type TrinketPair,
  type TrinketSimResult,
} from '../lib/trinket-results';
import { type ItemInfo, useItemInfo } from '../lib/useItemInfo';
import { useTrinketSources } from '../lib/useTrinketSources';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import {
  addItemsToWishlist,
  buildWishlistHref,
  buildWishlistOwnerKey,
  isWishlisted,
  removeFromWishlist,
} from '../lib/wishlist';
import { useDpsMetric } from './DpsMetricContext';
import { formatElapsed } from './ResultBanner';
import TierSlotMatrix from './trinket-results/TierSlotMatrix';
import TrinketRanking from './trinket-results/TrinketRanking';
import TrinketVerdictBanner, { type TrinketSimFacts } from './trinket-results/TrinketVerdictBanner';

function wishlistEntry(trinket: Trinket, info?: ItemInfo, source?: SourceNavigationItem) {
  const item: DropItem = {
    item_id: trinket.itemId,
    name: info?.name || trinket.name,
    icon: info?.icon || 'inv_misc_questionmark',
    quality: info?.quality ?? 4,
    ilevel: trinket.ilevel,
    encounter: source?.encounter || 'Trinket Matrix',
    instance_name: source?.instance_name,
    instance_id: source?.instance_id,
    source_type: source?.source_type || 'Trinket Matrix',
    inventory_type: 12,
    bonus_ids: trinket.bonusIds,
  };
  return {
    item,
    slot: 'trinket',
    meta: {
      ilvl: trinket.ilevel,
      bonusId: trinket.bonusIds[0],
      upgradeLabel: trinket.track || undefined,
    },
  };
}

function trinketsToGet(pair: TrinketPair): Trinket[] {
  return pair.trinkets.filter(
    (trinket) => !trinket.equipped && trinket.itemId > 0 && trinket.ilevel > 0
  );
}

interface TrinketTierHeatmapProps extends TrinketSimFacts {
  results: TrinketSimResult[];
  allowLegacyToggle?: boolean;
  playerRealm?: string;
  playerRegion?: string;
}

/** Results of a Trinket Matrix sim, and of a tier slot sim. */
export default function TrinketTierHeatmap({
  results,
  allowLegacyToggle = false,
  playerRealm,
  playerRegion,
  ...facts
}: TrinketTierHeatmapProps) {
  const { baseDps, dpsError, playerName, playerClass } = facts;
  const { label: dpsLabel } = useDpsMetric();
  const [includeOldSeasons, setIncludeOldSeasons] = useState(false);
  // A new object each time, so saving a second trinket also updates the button.
  const [feedback, setFeedback] = useState<{ pairKey: string; text: string } | null>(null);
  const owner = { name: playerName, realm: playerRealm, region: playerRegion };
  const ownerKey = buildWishlistOwnerKey(owner);

  const hasTrinkets = results.some(isTrinketResult);
  const tierResults = results.filter((result) =>
    (result.items || []).some((item) => item.heatmap_kind === 'tier')
  );
  const analysis = useMemo(
    () =>
      analyzeTrinketResults(results, {
        dpsError,
        includeOldSeasons: allowLegacyToggle && includeOldSeasons,
      }),
    [results, dpsError, allowLegacyToggle, includeOldSeasons]
  );
  const allTrinkets = [
    ...analysis.equipped,
    ...(analysis.locked ? [analysis.locked] : []),
    ...analysis.rows.map((row) => row.trinket),
  ];
  const itemInfo = useItemInfo(
    allTrinkets.map((trinket) => ({ item_id: trinket.itemId, bonus_ids: trinket.bonusIds }))
  );
  const sourceData = useTrinketSources(playerClass, hasTrinkets);
  useWowheadTooltips([allTrinkets.map((trinket) => trinket.key), itemInfo]);

  const isPairSaved = (pair: TrinketPair) => {
    const trinkets = trinketsToGet(pair);
    return (
      trinkets.length > 0 &&
      trinkets.every((trinket) => isWishlisted(trinket.itemId, ownerKey, trinket.ilevel))
    );
  };

  const toggleWishlist = (pair: TrinketPair) => {
    const trinkets = trinketsToGet(pair);
    const count = `${trinkets.length} trinket${trinkets.length === 1 ? '' : 's'}`;
    if (isPairSaved(pair)) {
      trinkets.forEach((trinket) => removeFromWishlist(trinket.itemId, ownerKey, trinket.ilevel));
      setFeedback({ pairKey: pair.key, text: `Removed ${count} from your wishlist.` });
      return;
    }
    const { added, skipped } = addItemsToWishlist(
      trinkets.map((trinket) =>
        wishlistEntry(trinket, itemInfo[trinket.itemId], sourceData.sources[trinket.itemId])
      ),
      ownerKey
    );
    setFeedback({
      pairKey: pair.key,
      text: `Added ${added} trinket${added === 1 ? '' : 's'} to your wishlist.${skipped > 0 ? ` ${skipped} was already there.` : ''}`,
    });
  };

  const wishlistMessage = (pair: TrinketPair) =>
    feedback?.pairKey === pair.key && (
      <>
        {feedback.text}{' '}
        <Link href={buildWishlistHref(owner)} className="text-gold hover:underline">
          Open wishlist
        </Link>
      </>
    );

  return (
    <div className="space-y-6">
      {analysis.pairs.length > 0 ? (
        <TrinketVerdictBanner {...facts} analysis={analysis} itemInfo={itemInfo} />
      ) : (
        <div className="card p-5">
          <h2 className="section-title">{dpsLabel} change compared with your current gear</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Current gear: {Math.round(baseDps).toLocaleString()} {dpsLabel}
            {facts.elapsedSeconds ? `, simmed in ${formatElapsed(facts.elapsedSeconds)}` : ''}
          </p>
        </div>
      )}

      {allowLegacyToggle && hasTrinkets && (
        <div className="card p-4">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-zinc-100">
                Include old-season and Turbulent trinkets
              </span>
              <span className="mt-0.5 block text-xs text-zinc-400">
                Off shows only trinkets from the raids and dungeons of this season.
              </span>
            </span>
            <input
              type="checkbox"
              aria-label="Include old-season and Turbulent trinkets"
              checked={includeOldSeasons}
              onChange={(event) => setIncludeOldSeasons(event.target.checked)}
            />
          </label>
          {analysis.pairs.length === 0 && (
            <p className="mt-3 text-sm text-amber-200">
              This sim has no trinkets from the current season. Turn this on to see the others.
            </p>
          )}
        </div>
      )}

      {analysis.pairs.length > 0 && (
        <TrinketRanking
          analysis={analysis}
          baseDps={baseDps}
          itemInfo={itemInfo}
          sourceData={sourceData}
          isPairSaved={isPairSaved}
          onToggleWishlist={toggleWishlist}
          wishlistMessage={wishlistMessage}
        />
      )}

      {tierResults.length > 0 && <TierSlotMatrix results={tierResults} />}
    </div>
  );
}

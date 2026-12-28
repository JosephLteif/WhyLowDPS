'use client';

import { AlertTriangle } from 'lucide-react';
import { useItemInfo } from '../lib/useItemInfo';

/** An item SimC could not find, so the sim ran with that slot empty. */
export interface SkippedItem {
  item_id: number;
  equipped: boolean;
}

const MAX_NAMES = 5;

export default function SkippedItemsWarning({ items }: { items?: SkippedItem[] }) {
  const skipped = Array.isArray(items) ? items : [];
  const info = useItemInfo(skipped.map((item) => ({ item_id: item.item_id })));
  if (skipped.length === 0) return null;

  const equipped = skipped.filter((item) => item.equipped);
  const others = skipped.filter((item) => !item.equipped);
  const names = (list: SkippedItem[]) => {
    const shown = list
      .slice(0, MAX_NAMES)
      .map((item) => info[item.item_id]?.name || `item ${item.item_id}`)
      .join(', ');
    return list.length > MAX_NAMES ? `${shown} and ${list.length - MAX_NAMES} more` : shown;
  };

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3"
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <div className="space-y-1 text-sm text-zinc-200">
        <p className="font-semibold text-amber-300">
          SimC doesn&apos;t know {skipped.length === 1 ? 'an item' : `${skipped.length} items`} in
          this sim, so it left {skipped.length === 1 ? 'it' : 'them'} out
        </p>
        {equipped.length > 0 && (
          <p>From your current gear: {names(equipped)}. Your real DPS is probably higher.</p>
        )}
        {others.length > 0 && (
          <p>
            From the compared items: {names(others)}. Don&apos;t trust the results that use them.
          </p>
        )}
        <p className="text-zinc-300">New items often need a newer SimC version.</p>
      </div>
    </div>
  );
}

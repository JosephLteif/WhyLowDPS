'use client';

import WowIcon from '../components/shared/WowIcon';
import type { BestResult, GearChange } from '../lib/result-summary';
import { SLOT_LABELS } from '../lib/types';
import { getWowheadData, getWowheadUrl, QUALITY_COLORS, useItemInfo } from '../lib/useItemInfo';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';

const NO_CHANGES: GearChange[] = [];

/**
 * What to swap to reach the best set, hanging from a line under the spec icon. The left padding
 * puts the line below the middle of that icon, so it follows the columns of a history row.
 */
export default function BestSetChanges({
  id,
  best,
  compact,
  onClose,
}: {
  id: string;
  best: BestResult;
  compact?: boolean;
  onClose: () => void;
}) {
  const changes = best.changes ?? NO_CHANGES;
  const setup = [
    ['Talents', best.talent_build],
    ['Traits', best.expansion_traits],
  ].filter(([, name]) => name);
  const branchClass = `before:border-border-light group-has-[button:hover]/changes:before:border-gold/60 after:border-border-light group-has-[button:hover]/changes:after:border-gold/60 relative flex min-h-9 min-w-0 items-center gap-2 py-1.5 pl-6 before:absolute before:top-0 before:left-0 before:h-[18px] before:w-4 before:rounded-bl-lg before:border-b before:border-l after:absolute after:top-0 after:bottom-0 after:left-0 after:border-l last:after:hidden ${
    compact
      ? 'sm:first:before:-top-3 sm:first:before:h-[30px]'
      : 'sm:first:before:-top-4 sm:first:before:h-[34px]'
  }`;
  const items = useItemInfo(changes);
  useWowheadTooltips([changes, Object.keys(items).length]);

  return (
    <div
      id={id}
      className={`group/changes relative pr-4 pb-3 pl-[79px] ${compact ? '' : 'lg:pl-[247px]'}`}
    >
      <ul aria-label="Changes for the best result">
        {setup.map(([label, name]) => (
          <li key={label} className={branchClass}>
            <span className="min-w-0 truncate text-xs font-medium text-zinc-200">{name}</span>
            <span className="shrink-0 text-xs text-zinc-400">{label}</span>
          </li>
        ))}
        {changes.map((change) => {
          const info = items[change.item_id];
          return (
            <li key={`${change.slot}-${change.item_id}`} className={branchClass}>
              {change.item_id > 0 ? (
                <a
                  href={getWowheadUrl(change.item_id)}
                  data-wowhead={`item=${change.item_id}&${getWowheadData(
                    change.bonus_ids,
                    change.ilevel,
                    change.enchant_id,
                    change.gem_id
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${info?.name || change.name} on Wowhead`}
                  className="shrink-0 rounded"
                >
                  <WowIcon
                    icon={info?.icon}
                    width={24}
                    height={24}
                    className="h-6 w-6 rounded object-cover"
                  />
                </a>
              ) : (
                <span className="h-6 w-6 shrink-0 rounded border border-white/10" aria-hidden />
              )}
              <span
                className="min-w-0 truncate text-xs font-medium"
                style={{ color: info ? QUALITY_COLORS[info.quality] : undefined }}
              >
                {info?.name || change.name || 'Nothing equipped'}
              </span>
              {change.ilevel > 0 && (
                <span className="shrink-0 text-xs text-zinc-300 tabular-nums">{change.ilevel}</span>
              )}
              <span
                className="shrink-0 text-xs text-zinc-400"
                title={
                  change.replaces
                    ? `Replaces ${change.replaces.name}${change.replaces.ilevel ? ` (${change.replaces.ilevel})` : ''}`
                    : undefined
                }
              >
                {SLOT_LABELS[change.slot] || change.slot}
              </span>
            </li>
          );
        })}
      </ul>
      {/* The arrow in the row does the same for keyboards and screen readers. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onClose}
        className={`absolute top-0 bottom-3 left-[69px] w-5 cursor-pointer ${compact ? '' : 'lg:left-[237px]'}`}
      />
    </div>
  );
}

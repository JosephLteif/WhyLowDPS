import { useRouter } from 'next/navigation';
import type { CSSProperties } from 'react';
import type { SourceTagLink } from '../../lib/source-navigation';
import { labelsEqual } from '../../lib/upgrade-preview';

const BADGE = 'rounded border px-2 py-0.5 text-xs font-semibold leading-none';

/** The color of the track the item ends on. */
function trackTagClass(label: string): string {
  const tier = label.split('->').pop()?.toLowerCase() || '';
  if (tier.includes('myth')) return 'border-orange-400/55 bg-orange-500/15 text-orange-200';
  if (tier.includes('hero')) return 'border-teal-400/45 bg-teal-500/12 text-teal-200';
  if (tier.includes('champ')) return 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200';
  if (tier.includes('vet')) return 'border-sky-400/45 bg-sky-500/12 text-sky-200';
  if (tier.includes('adv')) return 'border-lime-400/45 bg-lime-500/12 text-lime-200';
  if (tier.includes('exp')) return 'border-zinc-400/45 bg-zinc-500/12 text-zinc-200';
  return 'border-zinc-400/40 bg-zinc-500/10 text-zinc-200/90';
}

function tierColor(label: string): string {
  const tier = label.trim().toLowerCase();
  if (tier.includes('myth')) return 'rgba(249, 115, 22, 0.35)';
  if (tier.includes('hero')) return 'rgba(56, 189, 248, 0.32)';
  if (tier.includes('champ')) return 'rgba(16, 185, 129, 0.32)';
  if (tier.includes('vet')) return 'rgba(34, 211, 238, 0.30)';
  if (tier.includes('adv')) return 'rgba(132, 204, 22, 0.30)';
  if (tier.includes('exp')) return 'rgba(113, 113, 122, 0.30)';
  return 'rgba(20, 184, 166, 0.28)';
}

function tierTransitionStyle(label: string): CSSProperties | undefined {
  const segments = label
    .split(/\s*->\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (segments.length < 2) return undefined;
  const from = segments[segments.length - 2];
  const to = segments[segments.length - 1];
  if (labelsEqual(from, to)) return undefined;
  return {
    backgroundImage: `linear-gradient(90deg, ${tierColor(from)} 0%, ${tierColor(from)} 50%, ${tierColor(to)} 50%, ${tierColor(to)} 100%)`,
  };
}

interface ItemFactBadgesProps {
  ilevel?: number;
  /** Compared with the item you wear in that slot. */
  ilevelChange?: number;
  ilevelTooltip?: string;
  /** "Hero 3/6", or "Hero 1/6 -> Hero 3/6" for an upgrade of the item you wear. */
  track?: string;
  sourceTags?: SourceTagLink[];
  upgradeLevels?: number;
  fromVault?: boolean;
  /** For items with their icon on the right: the item level stays next to the icon. */
  reverse?: boolean;
}

/** What an item is and where it comes from, on one line under its name. */
export default function ItemFactBadges({
  ilevel = 0,
  ilevelChange = 0,
  ilevelTooltip,
  track = '',
  sourceTags = [],
  upgradeLevels = 0,
  fromVault = false,
  reverse = false,
}: ItemFactBadgesProps) {
  const router = useRouter();

  return (
    <div
      className={`flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden ${reverse ? 'flex-row-reverse' : ''}`}
    >
      {ilevel > 0 && (
        <span
          title={ilevelTooltip}
          className={`${BADGE} inline-flex shrink-0 items-center gap-1 border-zinc-400/40 bg-zinc-500/10 text-zinc-200 tabular-nums`}
        >
          iLvl {ilevel}
          {ilevelChange !== 0 && (
            <span className={ilevelChange > 0 ? 'text-emerald-400' : 'text-red-400'}>
              {ilevelChange > 0 ? '+' : ''}
              {ilevelChange}
            </span>
          )}
        </span>
      )}
      {track && (
        <span
          title={ilevelTooltip}
          className={`${BADGE} inline-flex shrink-0 items-center ${trackTagClass(track)}`}
          style={tierTransitionStyle(track)}
        >
          {track}
        </span>
      )}
      {sourceTags.map((tag) => (
        <button
          key={`${tag.path}:${tag.text}`}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            router.push(tag.path);
          }}
          className={`${BADGE} inline-flex max-w-full items-center border-amber-400/45 bg-amber-500/10 text-left break-words whitespace-normal text-amber-200 transition-colors hover:bg-amber-500/20`}
        >
          {tag.text}
        </button>
      ))}
      {upgradeLevels > 0 ? (
        <span className="shrink-0 text-xs font-semibold text-emerald-400">
          +{upgradeLevels} {upgradeLevels === 1 ? 'upgrade' : 'upgrades'}
        </span>
      ) : fromVault ? (
        <span className="shrink-0 text-xs font-semibold text-amber-400">Great Vault</span>
      ) : null}
    </div>
  );
}

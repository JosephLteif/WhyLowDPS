import {
  Calculator,
  ChartSpline,
  CircleArrowUp,
  FlaskConical,
  Gem,
  HandHeart,
  PackageSearch,
  Scale,
  Shield,
  Swords,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { simTypeLabel } from '../../lib/sim-tracking';

/** The same icons as the pages these sims are started from, where there is such a page. */
export const SIM_TYPE_ICONS: Record<string, LucideIcon> = {
  quick: Zap,
  top_gear: Shield,
  top_gear_exact_stats: Calculator,
  droptimizer: PackageSearch,
  upgrade_compare: CircleArrowUp,
  stat_weights: Scale,
  stat_plot: ChartSpline,
  external_buff_matrix: HandHeart,
  consumable_matrix: FlaskConical,
  trinket_tier_heatmap: Gem,
};

/** Shorter names for narrow columns. The full name shows on hover. */
const SHORT_LABELS: Record<string, string> = {
  external_buff_matrix: 'External Buffs',
  consumable_matrix: 'Consumables',
  trinket_tier_heatmap: 'Trinket / Tier',
};

export function SimTypeIcon({ simType }: { simType?: string }) {
  const Icon = SIM_TYPE_ICONS[simType ?? ''] ?? Swords;
  return <Icon aria-hidden className="text-gold h-4 w-4 shrink-0" strokeWidth={1.75} />;
}

export default function SimTypeLabel({
  simType,
  className = '',
}: {
  simType?: string;
  className?: string;
}) {
  const label = simTypeLabel(simType);
  const shortLabel = SHORT_LABELS[simType ?? ''];
  return (
    <span
      data-sim-type
      title={shortLabel && label}
      className={`min-w-0 items-center gap-2 text-[0.8125rem] font-medium text-zinc-100 ${className}`}
    >
      <SimTypeIcon simType={simType} />
      <span className="truncate">{shortLabel ?? label}</span>
    </span>
  );
}

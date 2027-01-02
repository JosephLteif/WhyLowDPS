import type { CSSProperties, ReactNode } from 'react';
import { pluralize } from '../lib/result-summary';
import { CLASS_COLORS } from '../lib/types';
import { useDpsMetric } from './DpsMetricContext';

export interface BannerStat {
  label: string;
  value: string;
  note?: string;
  noteClassName?: string;
  title?: string;
}

function formatClock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatElapsed(seconds: number): string {
  return seconds < 60 ? `${seconds.toFixed(1)}s` : formatClock(seconds);
}

interface SimStatsInput {
  dpsLabel: string;
  margin: number | null;
  /** Leave it out when the banner already shows this number. */
  currentDps?: number;
  fightLength?: number;
  desiredTargets?: number;
  iterations?: number;
  elapsedTime?: number;
  stageTimings?: Array<{ name: string; elapsed: number }>;
}

/** The facts about a sim that stand next to its answer. */
export function buildSimStats({
  dpsLabel,
  margin,
  currentDps,
  fightLength,
  desiredTargets,
  iterations,
  elapsedTime,
  stageTimings,
}: SimStatsInput): BannerStat[] {
  const stats: BannerStat[] = [];
  if (margin != null) {
    stats.push({
      label: 'Margin of error',
      value: `± ${Math.round(margin).toLocaleString()} ${dpsLabel}`,
      title: 'Smaller differences may just be chance.',
    });
  }
  if (currentDps != null) {
    stats.push({
      label: 'Current gear',
      value: `${Math.round(currentDps).toLocaleString()} ${dpsLabel}`,
    });
  }
  if (fightLength) stats.push({ label: 'Fight length', value: formatClock(fightLength) });
  if (desiredTargets) {
    stats.push({ label: 'Targets', value: pluralize(desiredTargets, 'boss', 'bosses') });
  }
  if (iterations) stats.push({ label: 'Iterations', value: iterations.toLocaleString() });
  if (elapsedTime != null) {
    stats.push({
      label: 'Sim time',
      value: formatElapsed(elapsedTime),
      title: stageTimings
        ?.map((stage) => `${stage.name}: ${formatElapsed(stage.elapsed)}`)
        .join('\n'),
    });
  }
  return stats;
}

/** Class colour for a label such as "Frost Mage" or "death_knight". */
export function classColorFromLabel(label: string | undefined): string | undefined {
  const normalized = label?.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!normalized) return undefined;
  // Longest name first, so "demon hunter" is not read as "hunter".
  const match = Object.keys(CLASS_COLORS)
    .sort((a, b) => b.length - a.length)
    .find((key) => {
      const name = key.replace(/_/g, ' ');
      return normalized === name || normalized.endsWith(` ${name}`);
    });
  return match && CLASS_COLORS[match];
}

interface ResultBannerProps {
  name: ReactNode;
  playerClass?: string;
  /** Shown after the class, such as the faction. */
  extra?: ReactNode;
  value: string;
  valueClassName?: string;
  stats: BannerStat[];
  /** What the number means and what to do about it. */
  children?: ReactNode;
}

/**
 * Top of a result. It reads down one edge: who, how much, compared with what, and what to do.
 * The tint is the class colour, and there is none when the class is unknown.
 */
export default function ResultBanner({
  name,
  playerClass,
  extra,
  value,
  valueClassName = 'text-white',
  stats,
  children,
}: ResultBannerProps) {
  const { label: dpsLabel } = useDpsMetric();
  const classColor = classColorFromLabel(playerClass);
  const tint: CSSProperties | undefined = classColor
    ? {
        backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${classColor} 13%, transparent), transparent 62%)`,
      }
    : undefined;

  return (
    <section className="card p-5 sm:p-6" style={tint}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div className="min-w-0 lg:flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-base">
            <span className="font-semibold text-white">{name}</span>
            {playerClass && (
              <span
                // Some class colours are too dark to read here, so lighten all of them.
                style={
                  classColor ? { color: `color-mix(in srgb, ${classColor} 70%, white)` } : undefined
                }
              >
                {playerClass}
              </span>
            )}
            {extra}
          </div>
          <p
            className={`mt-2 text-[2.75rem] leading-none font-semibold tracking-tight tabular-nums sm:text-[3.25rem] ${valueClassName}`}
          >
            {value} <span className="text-xl tracking-normal text-zinc-300">{dpsLabel}</span>
          </p>
          {children}
        </div>
        {stats.length > 0 && (
          <dl className="border-border grid grid-cols-3 gap-x-4 gap-y-3 border-t pt-4 text-sm sm:gap-x-7 lg:shrink-0 lg:border-t-0 lg:pt-0">
            {stats.map((stat) => (
              <div key={stat.label} title={stat.title || undefined}>
                <dt className="text-xs text-zinc-400">{stat.label}</dt>
                <dd className="font-medium text-zinc-100 tabular-nums">
                  <span className="whitespace-nowrap">{stat.value}</span>
                  {stat.note && (
                    <span
                      className={`block text-xs font-normal whitespace-nowrap sm:ml-1 sm:inline ${stat.noteClassName || 'text-zinc-300'}`}
                    >
                      {stat.note}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

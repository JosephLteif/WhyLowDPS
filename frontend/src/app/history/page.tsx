'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, GitCompareArrows, LayoutGrid, Pin, Search, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  API_URL,
  clearHistory,
  deleteSim,
  fetchJson,
  getConfig,
  getHistoryStats,
  type HistoryStats,
  setSimPinned,
  updateConfig,
} from '../lib/api';
import {
  pluralize,
  summarizeBestGain,
  summarizeOutcome,
  type BestResult,
} from '../lib/result-summary';
import { simResultHref } from '../lib/routes';
import { specLook } from '../lib/spec-icon';
import {
  clearScenarioSiblings,
  type ScenarioSibling,
  storeScenarioSiblings,
} from '../lib/scenario-siblings';
import { useAuth } from '../components/AuthContext';
import { useNotifications } from '../components/shared/NotificationSystem';
import SimTypeLabel, { SimTypeIcon } from '../components/shared/SimTypeLabel';
import WowIcon from '../components/shared/WowIcon';
import { trackSimulations, SIM_TYPE_LABELS } from '../lib/sim-tracking';
import { getDpsMetric } from '../lib/dps-metric';
import BestSetChanges from './BestSetChanges';
import { decodeHistoryCharacterFilter, encodeHistoryCharacterFilter } from './utils';
import { registerBottomBar } from '../components/shared/NotificationDock';

interface JobSummary {
  id: string;
  status: 'pending' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled';
  sim_type: string;
  created_at: string;
  fight_style: string;
  iterations: number;
  error_message: string | null;
  player_name: string | null;
  player_class: string | null;
  realm: string | null;
  dps: number | null;
  dps_metric?: string | null;
  batch_id: string | null;
  size_bytes: number;
  upgrades?: number | null;
  downgrades?: number | null;
  best_result?: BestResult | null;
  pinned?: boolean;
}

interface SelectionIntent {
  shiftKey?: boolean;
  additive?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  done: 'bg-emerald-500',
  running: 'bg-amber-500',
  paused: 'bg-sky-500',
  failed: 'bg-red-500',
  pending: 'bg-zinc-500',
  cancelled: 'bg-zinc-600',
};

const FIGHT_STYLE_SHORT: Record<string, string> = {
  Patchwerk: 'Patch',
  HecticAddCleave: 'Cleave',
  LightMovement: 'Move',
};

function TrashIcon() {
  return <Trash2 className="h-4 w-4" strokeWidth={2} />;
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <ChevronDown
      className={`h-4 w-4 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`}
      strokeWidth={2}
    />
  );
}

function SearchIcon() {
  return <Search className="h-4 w-4 text-zinc-400" strokeWidth={2} />;
}

function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <Pin
      className={`h-4 w-4 ${pinned ? 'fill-gold text-gold' : 'text-zinc-400'}`}
      strokeWidth={2}
    />
  );
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function formatDateHeader(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  if (target.getTime() === today.getTime()) return 'Today';
  if (target.getTime() === yesterday.getTime()) return 'Yesterday';

  return d.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function SimulationComparison({ sims, onClose }: { sims: JobSummary[]; onClose: () => void }) {
  if (sims.length !== 2) return null;
  const [left, right] = sims;
  const leftMetric = getDpsMetric({ result: { dps_metric: left.dps_metric } });
  const sameMetric = leftMetric === getDpsMetric({ result: { dps_metric: right.dps_metric } });
  const dpsDelta = (simDps(left) ?? 0) - (simDps(right) ?? 0);
  const renderValue = (value: string | number | null | undefined) =>
    value == null || value === '' ? '—' : String(value);

  return (
    <section className="card border-gold/20 bg-gold/[0.03] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-400">Comparison</p>
          <h2 className="mt-1 text-base font-semibold text-zinc-100">
            Selected simulation results
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          aria-label="Close comparison"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {[left, right].map((sim, index) => (
          <Link
            key={sim.id}
            href={simResultHref(sim.id)}
            className="border-border bg-surface-2/70 hover:border-gold/30 rounded-lg border p-3"
          >
            <p className="text-sm font-semibold text-zinc-200">
              {index === 0 ? 'Simulation A' : 'Simulation B'}
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-zinc-100">
              {sim.player_name || 'Unnamed character'}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <dt className="text-zinc-400">
                {getDpsMetric({ result: { dps_metric: sim.dps_metric } }).label}
              </dt>
              <dd className="text-right text-zinc-200 tabular-nums">
                {simDps(sim) == null ? '—' : Math.round(simDps(sim)!).toLocaleString()}
              </dd>
              <dt className="text-zinc-400">Type</dt>
              <dd className="text-right text-zinc-300">
                {SIM_TYPE_LABELS[sim.sim_type] || sim.sim_type}
              </dd>
              <dt className="text-zinc-400">Fight</dt>
              <dd className="text-right text-zinc-300">{renderValue(sim.fight_style)}</dd>
              <dt className="text-zinc-400">Iterations</dt>
              <dd className="text-right text-zinc-300">{renderValue(sim.iterations)}</dd>
              <dt className="text-zinc-400">Status</dt>
              <dd className="text-right text-zinc-300">{renderValue(sim.status)}</dd>
            </dl>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-xs text-zinc-400">
        {sameMetric ? (
          <>
            {leftMetric.label} difference:{' '}
            <span className={dpsDelta >= 0 ? 'text-emerald-300' : 'text-red-300'}>
              {dpsDelta >= 0 ? '+' : ''}
              {Math.round(dpsDelta).toLocaleString()}
            </span>
          </>
        ) : (
          'One result shows Group DPS and the other your own DPS, so they cannot be compared.'
        )}
      </p>
    </section>
  );
}

/** Tells sims of the same character apart. */
function describeSim(sim: JobSummary): string {
  const type = SIM_TYPE_LABELS[sim.sim_type] || sim.sim_type;
  return `${sim.player_name || 'the sim'} (${type}, ${timeAgo(sim.created_at)})`;
}

/** Spec icon and name in the class colour. An unknown class is written out instead. */
function CharacterName({ name, playerClass }: { name: string; playerClass: string | null }) {
  const look = specLook(playerClass);
  return (
    <>
      {look && (
        <span className="shrink-0" title={playerClass ?? undefined}>
          <WowIcon
            icon={look.icon}
            alt={playerClass ?? ''}
            width={20}
            height={20}
            className="h-5 w-5 rounded object-cover"
          />
        </span>
      )}
      <span className="max-w-40 shrink-0 truncate font-medium" style={{ color: look?.color }}>
        {name}
      </span>
      {!look && playerClass && <span className="shrink-0 text-zinc-400">{playerClass}</span>}
    </>
  );
}

/** The DPS of the sim, or of the best gear it compared. */
function simDps(sim: JobSummary): number | null {
  if (sim.dps != null || !sim.best_result) return sim.dps;
  return Math.max(sim.best_result.dps, sim.best_result.base_dps);
}

function bestGain(sim: JobSummary, best: BestResult) {
  const metric = getDpsMetric({ result: { dps_metric: sim.dps_metric } });
  return summarizeBestGain(best, sim.sim_type, metric);
}

function BestGainText({ sim, best }: { sim: JobSummary; best: BestResult }) {
  const gain = bestGain(sim, best);
  const counts = summarizeOutcome({
    simType: sim.sim_type,
    upgrades: sim.upgrades ?? 0,
    downgrades: sim.downgrades ?? 0,
  });
  return (
    <span
      className={`min-w-0 truncate text-xs ${gain.kind === 'close' ? 'text-zinc-400' : 'text-zinc-300'}`}
      title={counts}
    >
      {gain.kind === 'gain' && (
        <span className="font-medium text-emerald-400 tabular-nums">{gain.percent} </span>
      )}
      {gain.label}
    </span>
  );
}

/** Fixed width, so the columns line up whichever buttons a row has. */
const ROW_ACTIONS_WIDTH = 'sm:w-[9.5rem]';

function SimRow({
  sim,
  compact,
  onDelete,
  siblingGroup,
  selectable,
  selected,
  onSelectToggle,
  onTogglePinned,
  onRerun,
}: {
  sim: JobSummary;
  compact?: boolean;
  onDelete?: (id: string) => void;
  siblingGroup?: JobSummary[];
  selectable?: boolean;
  selected?: boolean;
  onSelectToggle?: (id: string, checked: boolean, intent?: SelectionIntent) => void;
  onTogglePinned?: (id: string, pinned: boolean) => void;
  onRerun?: (sim: JobSummary) => void;
}) {
  const dps = simDps(sim);
  const [showChanges, setShowChanges] = useState(false);
  const changesId = useId();
  const best = sim.status === 'done' ? sim.best_result : null;
  const better = best && bestGain(sim, best).kind === 'gain' ? best : null;
  const hasChanges =
    !!better && !!(better.changes?.length || better.talent_build || better.expansion_traits);

  return (
    <div>
      <div
        className={`group flex min-w-0 flex-wrap items-center transition-colors sm:flex-nowrap ${
          selected ? 'bg-gold/[0.08] ring-gold/20 ring-1 ring-inset' : 'hover:bg-white/[0.05]'
        }`}
        data-selected={selected}
        data-history-row
      >
        {selectable && (
          <div className="flex shrink-0 items-center pl-4">
            <input
              type="checkbox"
              checked={!!selected}
              onChange={(e) => {
                const event = e.nativeEvent as MouseEvent;
                onSelectToggle?.(sim.id, e.target.checked, {
                  shiftKey: event.shiftKey,
                  additive: event.ctrlKey || event.metaKey,
                });
              }}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${describeSim(sim)}`}
            />
          </div>
        )}
        <span className="flex shrink-0 justify-center pl-3">
          {hasChanges ? (
            <button
              type="button"
              onClick={() => setShowChanges(!showChanges)}
              aria-expanded={showChanges}
              aria-controls={changesId}
              aria-label={`Changes for the best result: ${describeSim(sim)}`}
              title={showChanges ? 'Hide changes' : 'Show what to change'}
              className="focus-visible:ring-gold/60 -m-2 rounded-md p-2 focus-visible:ring-2 focus-visible:outline-none"
            >
              <ChevronIcon open={showChanges} />
            </button>
          ) : (
            <span className="flex w-4 justify-center">
              <span
                className={`h-1.5 w-1.5 rounded-full ${STATUS_COLORS[sim.status] || STATUS_COLORS.pending}`}
              />
            </span>
          )}
        </span>
        <Link
          href={simResultHref(sim.id)}
          onClick={(e) => {
            if (selectable && (e.shiftKey || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              e.stopPropagation();
              onSelectToggle?.(sim.id, e.shiftKey ? true : !selected, {
                shiftKey: e.shiftKey,
                additive: e.ctrlKey || e.metaKey,
              });
              return;
            }
            if (!siblingGroup || siblingGroup.length <= 1) {
              clearScenarioSiblings();
              return;
            }
            const siblings: ScenarioSibling[] = siblingGroup.map((s, idx) => ({
              id: s.id,
              fightStyle: s.fight_style || 'Patchwerk',
              targetCount: 0,
              fightLength: 0,
              simType: SIM_TYPE_LABELS[s.sim_type] || s.sim_type || `Scenario ${idx + 1}`,
            }));
            storeScenarioSiblings(siblings);
          }}
          className={`flex min-w-0 flex-1 items-center gap-2 pr-3 pl-2 ${compact ? 'py-2' : 'py-3'}`}
        >
          {!compact && (
            <SimTypeLabel simType={sim.sim_type} className="hidden w-40 shrink-0 lg:flex" />
          )}
          <div className="min-w-0 flex-1">
            {sim.player_name ? (
              <span
                className={`flex min-w-0 items-center gap-2 text-zinc-200 ${compact ? 'text-xs' : 'text-sm'}`}
              >
                <CharacterName name={sim.player_name} playerClass={sim.player_class} />
                {sim.pinned && (
                  <span className="border-gold/30 bg-gold/10 text-gold inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium">
                    <PinIcon pinned />
                    <span className="sr-only sm:not-sr-only">Pinned</span>
                  </span>
                )}
                {sim.status === 'failed' && (
                  <span className="hidden shrink-0 text-xs text-red-300 sm:inline">Failed</span>
                )}
                {sim.sim_type === 'top_gear_exact_stats' && (
                  <span className="inline-flex shrink-0 items-center rounded border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 text-xs font-medium text-sky-300">
                    Stats Sim
                  </span>
                )}
                {sim.status === 'done' && sim.best_result && (
                  <BestGainText sim={sim} best={sim.best_result} />
                )}
              </span>
            ) : sim.status === 'failed' ? (
              <span className={`block truncate text-red-400/80 ${compact ? 'text-xs' : 'text-sm'}`}>
                {sim.error_message || 'Failed'}
              </span>
            ) : (
              <span className={`block truncate text-zinc-400 ${compact ? 'text-xs' : 'text-sm'}`}>
                {sim.status === 'running'
                  ? 'Simulating...'
                  : sim.status === 'paused'
                    ? 'Paused'
                    : 'Pending...'}
              </span>
            )}
            {/* The type and time columns do not fit on a phone. */}
            <span className="block truncate text-xs text-zinc-400 sm:hidden">
              {sim.status === 'failed' || sim.status === 'cancelled'
                ? `${sim.status === 'failed' ? 'Failed' : 'Cancelled'} · `
                : ''}
              {SIM_TYPE_LABELS[sim.sim_type] || sim.sim_type} · {timeAgo(sim.created_at)}
            </span>
          </div>
          <span className="w-16 shrink-0 text-right text-sm text-zinc-200 tabular-nums sm:w-20">
            {dps ? Math.round(dps).toLocaleString() : '—'}
            {dps && sim.dps_metric ? (
              <span className="text-2xs block text-zinc-400">
                {getDpsMetric({ result: { dps_metric: sim.dps_metric } }).label}
              </span>
            ) : null}
          </span>
          <span className="hidden w-24 shrink-0 text-right text-xs text-zinc-400 sm:block">
            {FIGHT_STYLE_SHORT[sim.fight_style] || sim.fight_style}
          </span>
          <div className="hidden w-20 shrink-0 text-right sm:block">
            <div className="text-2xs text-zinc-400">{timeAgo(sim.created_at)}</div>
            {sim.size_bytes > 0 && (
              <div className="text-xs text-zinc-400 tabular-nums">{formatSize(sim.size_bytes)}</div>
            )}
          </div>
        </Link>
        <div
          className={`flex w-full shrink-0 items-center justify-end gap-2 px-3 pb-3 sm:mr-4 sm:gap-1 sm:px-0 sm:pb-0 ${ROW_ACTIONS_WIDTH}`}
        >
          {onTogglePinned && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTogglePinned(sim.id, !(sim.pinned ?? false));
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:outline-none ${sim.pinned ? 'border-gold/40 bg-gold/10 text-gold hover:bg-gold/20 focus-visible:ring-gold/60' : 'hover:border-gold/30 hover:bg-gold/10 hover:text-gold focus-visible:ring-gold/60 border-white/10 bg-white/[0.03] text-zinc-400'}`}
              title={sim.pinned ? 'Unpin' : 'Pin'}
              aria-label={sim.pinned ? 'Unpin simulation' : 'Pin simulation'}
            >
              <PinIcon pinned={!!sim.pinned} />
            </button>
          )}
          {onRerun && sim.status !== 'running' && sim.status !== 'pending' && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRerun(sim);
              }}
              className="btn-sm focus-visible:ring-gold/60 h-7 px-2 py-0 focus-visible:ring-2 focus-visible:outline-none"
              title="Run the same sim again"
              aria-label={`Run again: ${describeSim(sim)}`}
            >
              Run again
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (confirm(`Delete ${describeSim(sim)}? This can't be undone.`)) onDelete(sim.id);
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-400/30 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20 hover:text-red-200 focus-visible:ring-2 focus-visible:ring-red-300/60 focus-visible:outline-none"
              title="Delete"
              aria-label={`Delete ${describeSim(sim)}`}
            >
              <TrashIcon />
            </button>
          )}
        </div>
      </div>
      {showChanges && better && hasChanges && (
        <BestSetChanges
          id={changesId}
          best={better}
          compact={compact}
          onClose={() => setShowChanges(false)}
        />
      )}
    </div>
  );
}

type HistoryEntry =
  { type: 'single'; sim: JobSummary } | { type: 'batch'; batchId: string; sims: JobSummary[] };

function historyEntryIds(entries: HistoryEntry[]): string[] {
  return entries.flatMap((entry) =>
    entry.type === 'single' ? [entry.sim.id] : entry.sims.map((sim) => sim.id)
  );
}

function groupByBatch(sims: JobSummary[]): HistoryEntry[] {
  const topGearExactType = 'top_gear_exact_stats';
  const byId = new Map<string, JobSummary>();
  sims.forEach((sim) => byId.set(sim.id, sim));

  // Build parent-linked groups for exact stats sims so they render under the parent sim row.
  const parentLinkedChildren = new Map<string, JobSummary[]>();
  const consumedIds = new Set<string>();
  sims.forEach((sim) => {
    if (sim.sim_type !== topGearExactType) return;
    if (!sim.batch_id) return;
    const parent = byId.get(sim.batch_id);
    if (!parent) return;
    // Allow linking under any real parent sim type (Top Gear, Drop Finder, etc),
    // but avoid nesting under another exact-stats child.
    if (parent.sim_type === topGearExactType) return;
    const arr = parentLinkedChildren.get(parent.id) || [];
    arr.push(sim);
    parentLinkedChildren.set(parent.id, arr);
    consumedIds.add(sim.id);
  });

  const entries: HistoryEntry[] = [];
  const batchMap = new Map<string, JobSummary[]>();
  const singles: { index: number; sim: JobSummary }[] = [];

  sims.forEach((sim, index) => {
    if (consumedIds.has(sim.id)) return;
    if (sim.batch_id) {
      let group = batchMap.get(sim.batch_id);
      if (!group) {
        group = [];
        batchMap.set(sim.batch_id, group);
        singles.push({ index, sim });
      }
      group.push(sim);
    } else {
      singles.push({ index, sim });
    }
  });

  const seen = new Set<string>();
  for (const { sim } of singles) {
    const linkedChildren = parentLinkedChildren.get(sim.id);
    if (linkedChildren && linkedChildren.length > 0) {
      entries.push({
        type: 'batch',
        batchId: `parent-${sim.id}`,
        sims: [sim, ...linkedChildren],
      });
      continue;
    }
    if (sim.batch_id) {
      if (seen.has(sim.batch_id)) continue;
      seen.add(sim.batch_id);
      entries.push({ type: 'batch', batchId: sim.batch_id, sims: batchMap.get(sim.batch_id)! });
    } else {
      entries.push({ type: 'single', sim });
    }
  }
  return entries;
}

function BatchGroup({
  entry,
  onDelete,
  selectedIds,
  onBatchSelectToggle,
  onRowSelectToggle,
  onTogglePinned,
  onRerun,
}: {
  entry: Extract<HistoryEntry, { type: 'batch' }>;
  onDelete?: (id: string) => void;
  selectedIds?: Set<string>;
  onBatchSelectToggle?: (ids: string[], checked: boolean, intent?: SelectionIntent) => void;
  onRowSelectToggle?: (id: string, checked: boolean, intent?: SelectionIntent) => void;
  onTogglePinned?: (id: string, pinned: boolean) => void;
  onRerun?: (sim: JobSummary) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const first = entry.sims[0];
  const simType = SIM_TYPE_LABELS[first?.sim_type] || first?.sim_type || 'Sim';
  // Exact-stats sims sit under the sim they belong to. They are not scenarios.
  const hasStatsSims = entry.batchId.startsWith('parent-');
  const bestDps = Math.max(...entry.sims.map((s) => simDps(s) ?? 0));
  const batchSize = entry.sims.reduce((acc, s) => acc + s.size_bytes, 0);
  const batchIds = entry.sims.map((s) => s.id);
  const selectedCount = batchIds.filter((id) => selectedIds?.has(id)).length;
  const isBatchChecked = selectedCount > 0 && selectedCount === batchIds.length;
  const isBatchIndeterminate = selectedCount > 0 && selectedCount < batchIds.length;

  return (
    <div className="border-border border-b last:border-b-0">
      <div
        className={`group relative flex min-w-0 cursor-pointer items-center transition-colors ${
          selectedCount > 0
            ? 'bg-gold/[0.08] ring-gold/20 ring-1 ring-inset'
            : 'hover:bg-white/[0.05]'
        }`}
        onClick={() => setIsOpen(!isOpen)}
        data-selected={selectedCount > 0}
        data-history-row
      >
        <div className="flex shrink-0 items-center pl-4">
          <input
            type="checkbox"
            checked={isBatchChecked}
            ref={(el) => {
              if (!el) return;
              el.indeterminate = isBatchIndeterminate;
            }}
            onChange={(e) => {
              const event = e.nativeEvent as MouseEvent;
              onBatchSelectToggle?.(batchIds, e.target.checked, {
                shiftKey: event.shiftKey,
                additive: event.ctrlKey || event.metaKey,
              });
            }}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Select ${entry.sims.length} sims of ${first?.player_name || 'this character'}`}
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 px-3 py-3">
          <span className="flex w-4 shrink-0 justify-center">
            <ChevronIcon open={isOpen} />
          </span>

          <SimTypeLabel simType={first?.sim_type} className="hidden w-40 shrink-0 lg:flex" />

          <div className="min-w-0 flex-1">
            {/* The click bubbles up to the row. */}
            <button
              type="button"
              aria-expanded={isOpen}
              className="flex max-w-full min-w-0 items-center gap-2 text-left text-sm text-zinc-200"
            >
              <CharacterName
                name={first?.player_name || 'Character'}
                playerClass={first?.player_class ?? null}
              />
              <span className="shrink-0 text-xs text-zinc-300">
                {hasStatsSims ? 'with exact stats' : pluralize(entry.sims.length, 'scenario')}
              </span>
            </button>
            <span className="block truncate text-xs text-zinc-400 sm:hidden">
              {simType} · {timeAgo(first?.created_at)}
            </span>
          </div>

          <span className="w-16 shrink-0 text-right text-sm text-zinc-200 tabular-nums sm:w-20">
            {bestDps > 0 ? Math.round(bestDps).toLocaleString() : '—'}
          </span>

          <span className="hidden w-24 shrink-0 sm:block" />

          <div className="hidden w-20 shrink-0 text-right sm:block">
            <div className="text-2xs text-zinc-400">{timeAgo(first?.created_at)}</div>
            {batchSize > 0 && (
              <div className="text-xs text-zinc-400 tabular-nums">{formatSize(batchSize)}</div>
            )}
          </div>
        </div>
        <div
          className={`mr-3 flex shrink-0 items-center justify-end gap-1 sm:mr-4 ${ROW_ACTIONS_WIDTH}`}
        >
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(`Delete these ${entry.sims.length} sims? This can't be undone.`)) {
                  entry.sims.forEach((s) => onDelete(s.id));
                }
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-400/30 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20 hover:text-red-200 focus-visible:ring-2 focus-visible:ring-red-300/60 focus-visible:outline-none"
              title="Delete all sims in this group"
              aria-label={`Delete all ${entry.sims.length} sims in this group`}
            >
              <TrashIcon />
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="border-border/50 bg-surface-2/50 border-t pl-4">
          <div className="divide-border/30 divide-y">
            {entry.sims.map((sim) => (
              <SimRow
                key={sim.id}
                sim={sim}
                compact
                onDelete={onDelete}
                siblingGroup={entry.sims}
                selectable
                selected={selectedIds?.has(sim.id)}
                onSelectToggle={onRowSelectToggle}
                onTogglePinned={onTogglePinned}
                onRerun={onRerun}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function HistoryPage() {
  const { lightMode } = useAuth();
  const { notify } = useNotifications();
  const router = useRouter();
  const [sims, setSims] = useState<JobSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [pinFilter, setPinFilter] = useState<'all' | 'pinned' | 'unpinned'>('all');
  const [simTypeFilter, setSimTypeFilter] = useState('all');
  const selectionAnchorId = useRef<string | null>(null);
  const [character, setCharacter] = useState<{
    name: string;
    realm: string;
    region?: string;
  } | null>(null);
  const [bnetCharacters, setBnetCharacters] = useState<
    { name: string; realm: string; region: string; source?: 'bnet' | 'history' }[]
  >([]);
  const [stats, setStats] = useState<HistoryStats | null>(null);
  const [maxJobs, setMaxJobs] = useState<number>(50);
  const [search, setSearch] = useState('');
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkPinning, setBulkPinning] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [rerunError, setRerunError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Fetch account characters and historical characters
    Promise.all([
      lightMode
        ? Promise.resolve({ characters: [] })
        : fetchJson<{ characters: any[] }>(`${API_URL}/api/bnet/user/characters`).catch(() => ({
            characters: [],
          })),
      fetchJson<any[]>(`${API_URL}/api/history/characters`).catch(() => []),
    ])

      .then(([bnetResponse, historyData]) => {
        const bnetList = Array.isArray(bnetResponse)
          ? bnetResponse
          : bnetResponse?.characters || [];
        const merged: any[] = bnetList.map((c: any) => ({ ...c, source: 'bnet' }));
        const historyList = Array.isArray(historyData) ? historyData : [];

        for (const h of historyList) {
          if (
            !merged.find(
              (m) =>
                m.name.toLowerCase() === h.name.toLowerCase() &&
                m.realm.toLowerCase() === h.realm.toLowerCase()
            )
          ) {
            merged.push({ ...h, source: 'history' });
          }
        }
        setBnetCharacters(merged);
      })
      .catch(() => {});
  }, [lightMode]);

  const refreshHistory = useCallback(async () => {
    try {
      let url = `${API_URL}/api/sims`;
      if (showPinnedOnly) {
        url += '?pinned_only=true';
      } else if (character && character.name && character.realm) {
        url += `?player=${encodeURIComponent(character.name)}&realm=${encodeURIComponent(character.realm)}&linked_only=true`;
      }

      const [simsData, statsData] = await Promise.all([
        fetchJson<JobSummary[]>(url),
        getHistoryStats(),
      ]);
      setSims(simsData);
      setStats(statsData);
      selectionAnchorId.current = null;
      setSelectedIds(new Set());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load simulation history.');
    }
  }, [character, showPinnedOnly]);

  useEffect(() => {
    setLoading(true);
    // Initial fetch for history and configuration
    Promise.all([refreshHistory(), getConfig().then((cfg) => setMaxJobs(cfg.max_jobs))]).finally(
      () => setLoading(false)
    );
  }, [refreshHistory]);

  const handleDelete = async (id: string) => {
    try {
      await deleteSim(id);
      await refreshHistory();
    } catch (err) {
      notify({
        title: 'Could not delete simulation',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleRerun = useCallback(
    async (sim: JobSummary) => {
      setRerunError(null);
      try {
        const response = await fetchJson<{ id?: string }>(
          `${API_URL}/api/sim/${encodeURIComponent(sim.id)}/rerun`,
          { method: 'POST' }
        );
        if (!response?.id) throw new Error('No simulation ID');
        trackSimulations([
          { id: response.id, simType: sim.sim_type, playerName: sim.player_name || undefined },
        ]);
        router.push(simResultHref(response.id));
      } catch {
        setRerunError("Couldn't run this sim again. The original result is still available.");
      }
    },
    [router]
  );

  const handleTogglePinned = async (id: string, pinned: boolean) => {
    setSims((prev) => prev.map((sim) => (sim.id === id ? { ...sim, pinned } : sim)));
    try {
      await setSimPinned(id, pinned);
    } catch {
      setSims((prev) => prev.map((sim) => (sim.id === id ? { ...sim, pinned: !pinned } : sim)));
    }
  };

  const handleClear = async () => {
    if (
      !confirm(
        "Delete all finished, failed and cancelled sims, including pinned ones? This can't be undone."
      )
    )
      return;
    try {
      await clearHistory();
      await refreshHistory();
    } catch (err) {
      notify({
        title: 'Could not clear history',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleMaxJobsChange = async (val: string) => {
    const num = parseInt(val);
    if (isNaN(num) || num < 1) return;
    setMaxJobs(num);
    try {
      await updateConfig({ max_jobs: num });
      await refreshHistory();
    } catch (err) {
      notify({
        title: 'Could not update history limit',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const filteredEntries = useMemo(() => {
    const query = search.toLowerCase().trim();
    const typeFiltered =
      simTypeFilter === 'all' ? sims : sims.filter((s) => s.sim_type === simTypeFilter);
    const filtered = query
      ? typeFiltered.filter(
          (s) =>
            s.player_name?.toLowerCase().includes(query) ||
            s.sim_type.toLowerCase().includes(query) ||
            SIM_TYPE_LABELS[s.sim_type]?.toLowerCase().includes(query) ||
            s.player_class?.toLowerCase().includes(query)
        )
      : typeFiltered;
    const pinFiltered =
      pinFilter === 'all'
        ? filtered
        : pinFilter === 'pinned'
          ? filtered.filter((s) => !!s.pinned)
          : filtered.filter((s) => !s.pinned);

    const grouped = groupByBatch(pinFiltered);

    // Group by date
    const dateGroups: Record<string, HistoryEntry[]> = {};
    grouped.forEach((entry) => {
      const date = entry.type === 'single' ? entry.sim.created_at : entry.sims[0].created_at;
      const header = formatDateHeader(date);
      if (!dateGroups[header]) dateGroups[header] = [];
      dateGroups[header].push(entry);
    });

    return dateGroups;
  }, [sims, search, pinFilter, simTypeFilter]);

  const availableSimTypes = useMemo(() => {
    return Array.from(new Set(sims.map((sim) => sim.sim_type))).sort((a, b) => {
      const labelA = SIM_TYPE_LABELS[a] || a;
      const labelB = SIM_TYPE_LABELS[b] || b;
      return labelA.localeCompare(labelB);
    });
  }, [sims]);

  const pinnedCount = useMemo(() => sims.filter((s) => !!s.pinned).length, [sims]);
  const unpinnedCount = useMemo(() => sims.filter((s) => !s.pinned).length, [sims]);

  const visibleIds = useMemo(() => {
    return Object.values(filteredEntries).flatMap(historyEntryIds);
  }, [filteredEntries]);

  const handleToggleSelectionForIds = useCallback(
    (ids: string[], checked: boolean, intent: SelectionIntent = {}) => {
      const anchorId = selectionAnchorId.current;
      selectionAnchorId.current = ids.length > 0 ? ids[ids.length - 1] : anchorId;

      setSelectedIds((prev) => {
        const next = new Set(prev);
        const anchorIndex = intent.shiftKey && anchorId ? visibleIds.indexOf(anchorId) : -1;
        const targetIndex = intent.shiftKey && ids.length > 0 ? visibleIds.indexOf(ids[0]) : -1;
        const selectedRange =
          anchorIndex >= 0 && targetIndex >= 0
            ? visibleIds.slice(
                Math.min(anchorIndex, targetIndex),
                Math.max(anchorIndex, targetIndex) + 1
              )
            : ids;

        if (checked && !intent.additive) next.clear();
        selectedRange.forEach((id) => {
          if (checked) next.add(id);
          else next.delete(id);
        });
        return next;
      });
    },
    [visibleIds]
  );

  const handleToggleSelection = useCallback(
    (id: string, checked: boolean, intent?: SelectionIntent) => {
      handleToggleSelectionForIds([id], checked, intent);
    },
    [handleToggleSelectionForIds]
  );

  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));
  const comparisonSims = useMemo(
    () =>
      compareIds
        .map((id) => sims.find((sim) => sim.id === id))
        .filter((sim): sim is JobSummary => !!sim),
    [compareIds, sims]
  );

  const handleToggleSelectAllVisible = useCallback(
    (checked: boolean) => {
      selectionAnchorId.current = visibleIds.length > 0 ? visibleIds[visibleIds.length - 1] : null;
      setSelectedIds((prev) => {
        const next = new Set(prev);
        visibleIds.forEach((id) => {
          if (checked) next.add(id);
          else next.delete(id);
        });
        return next;
      });
    },
    [visibleIds]
  );

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} selected simulation record(s)?`)) return;
    setBulkDeleting(true);
    const ids = Array.from(selectedIds);
    try {
      const results = await Promise.allSettled(ids.map((id) => deleteSim(id)));
      await refreshHistory();
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) {
        notify({
          title: 'Some simulations could not be deleted',
          description: `${failed} of ${ids.length} selected records could not be deleted.`,
          variant: 'error',
        });
      }
    } catch (err) {
      notify({
        title: 'Could not delete all selected simulations',
        description: err instanceof Error ? err.message : 'Some records may not have been deleted.',
        variant: 'error',
      });
    } finally {
      setBulkDeleting(false);
    }
  }, [notify, refreshHistory, selectedIds]);

  const handleBulkPin = useCallback(
    async (pinned: boolean) => {
      if (selectedIds.size === 0) return;
      const ids = Array.from(selectedIds);
      const previousPinned = new Map(
        sims.filter((sim) => selectedIds.has(sim.id)).map((sim) => [sim.id, Boolean(sim.pinned)])
      );
      setBulkPinning(true);
      setSims((prev) => prev.map((sim) => (selectedIds.has(sim.id) ? { ...sim, pinned } : sim)));
      try {
        const results = await Promise.allSettled(ids.map((id) => setSimPinned(id, pinned)));
        await refreshHistory();
        const failed = results.filter((result) => result.status === 'rejected').length;
        if (failed > 0) {
          notify({
            title: 'Some pinned states could not be updated',
            description: `${failed} of ${ids.length} selected records could not be updated.`,
            variant: 'error',
          });
        }
      } catch {
        setSims((prev) =>
          prev.map((sim) =>
            previousPinned.has(sim.id) ? { ...sim, pinned: previousPinned.get(sim.id) } : sim
          )
        );
        notify({
          title: 'Could not update pinned state',
          description: 'The selected records could not be refreshed from the server.',
          variant: 'error',
        });
      } finally {
        setBulkPinning(false);
      }
    },
    [notify, refreshHistory, selectedIds, sims]
  );

  if (loading) {
    return (
      <div className="py-12 text-center">
        <p className="text-muted text-sm">Loading history...</p>
      </div>
    );
  }

  const groupKeys = Object.keys(filteredEntries);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 px-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="page-title">Simulation history</h1>
          {stats && (
            <span className="text-xs text-zinc-400">
              {unpinnedCount} regular + {pinnedCount} pinned &middot; {formatSize(stats.size_bytes)}
            </span>
          )}
        </div>
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200"
          >
            <div className="flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void refreshHistory()}
                className="font-semibold hover:text-white"
              >
                Try again
              </button>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:flex xl:flex-wrap xl:items-center">
          <select
            id="history-character-filter"
            aria-label="Character"
            className="field-sm w-full min-w-0 xl:w-48"
            value={character ? encodeHistoryCharacterFilter(character) : 'all'}
            onChange={(e) => {
              setCharacter(decodeHistoryCharacterFilter(e.target.value));
            }}
          >
            <option value="all">All characters</option>
            {bnetCharacters.map((c, i) => (
              <option key={i} value={encodeHistoryCharacterFilter(c)}>
                {c.name} - {c.realm} {c.source === 'history' ? '(History)' : ''}
              </option>
            ))}
          </select>
          <select
            id="history-sim-type-filter"
            aria-label="Sim type"
            className="field-sm w-full min-w-0 xl:w-48"
            value={simTypeFilter}
            onChange={(e) => setSimTypeFilter(e.target.value)}
          >
            <option value="all">
              <LayoutGrid aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              All sim types
            </option>
            {availableSimTypes.map((simType) => (
              <option key={simType} value={simType}>
                <SimTypeIcon simType={simType} />
                {SIM_TYPE_LABELS[simType] || simType.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
          <select
            id="history-pin-filter"
            aria-label="Pinned"
            className="field-sm w-full min-w-0 xl:w-36"
            value={pinFilter}
            onChange={(e) => {
              const val = e.target.value as 'all' | 'pinned' | 'unpinned';
              setPinFilter(val);
              setShowPinnedOnly(val === 'pinned');
            }}
          >
            <option value="all">Pinned or not</option>
            <option value="pinned">Pinned only</option>
            <option value="unpinned">Not pinned</option>
          </select>
          <div className="relative min-w-0">
            <div className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center">
              <SearchIcon />
            </div>
            <input
              aria-label="Search history"
              type="text"
              placeholder="Search history"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field-sm w-full pl-8 xl:w-48"
            />
          </div>
          <div className="flex items-center justify-between gap-4 sm:col-span-2 xl:ml-auto">
            <label className="flex items-center gap-2 text-sm whitespace-nowrap text-zinc-200">
              Keep last
              <input
                type="number"
                min={1}
                value={maxJobs}
                onChange={(e) => setMaxJobs(parseInt(e.target.value) || 0)}
                onBlur={(e) => handleMaxJobsChange(e.target.value)}
                aria-label="Keep last"
                className="field-sm w-14 text-center"
              />
              sims
            </label>
            {sims.length > 0 && (
              <button
                onClick={handleClear}
                className="h-10 rounded-lg bg-red-500/10 px-3 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20 sm:h-8"
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      </div>

      {rerunError && (
        <div
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200"
          role="alert"
        >
          {rerunError}
        </div>
      )}
      {comparisonSims.length === 2 && (
        <SimulationComparison sims={comparisonSims} onClose={() => setCompareIds([])} />
      )}

      {groupKeys.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-muted text-sm">
            {search
              ? 'No records match your search.'
              : pinFilter === 'pinned'
                ? 'No pinned simulations found.'
                : pinFilter === 'unpinned'
                  ? 'No unpinned simulations found.'
                  : character
                    ? `No simulations found for ${character.name} on ${character.realm}.`
                    : 'No simulations yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="border-border bg-surface/95 sticky top-[var(--app-header-height)] z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2 backdrop-blur">
            <label className="inline-flex items-center gap-4 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                ref={(el) => {
                  if (!el) return;
                  el.indeterminate = !allVisibleSelected && someVisibleSelected;
                }}
                onChange={(e) => handleToggleSelectAllVisible(e.target.checked)}
              />
              Select all visible
            </label>
            <span className="text-xs text-zinc-400">{selectedIds.size} selected</span>
          </div>
          {groupKeys.map((group) => {
            const groupIds = historyEntryIds(filteredEntries[group]);
            const groupSelectedCount = groupIds.filter((id) => selectedIds.has(id)).length;
            const groupAllSelected = groupIds.length > 0 && groupSelectedCount === groupIds.length;

            return (
              <div key={group} className="space-y-2">
                <h3 className="flex items-center px-[17px] text-sm font-semibold text-zinc-200">
                  <label
                    className="-my-1 flex min-w-0 cursor-pointer items-center gap-4 py-1 transition-colors hover:text-white hover:[&>input:not(:checked)]:border-zinc-300"
                    title="Select every sim from this day"
                  >
                    <input
                      type="checkbox"
                      checked={groupAllSelected}
                      ref={(el) => {
                        if (!el) return;
                        el.indeterminate = groupSelectedCount > 0 && !groupAllSelected;
                      }}
                      onChange={(e) => {
                        const event = e.nativeEvent as MouseEvent;
                        handleToggleSelectionForIds(groupIds, e.target.checked, {
                          additive: event.ctrlKey || event.metaKey,
                        });
                      }}
                      aria-label={`Select all simulations from ${group}`}
                    />
                    <span className="truncate">{group}</span>
                  </label>
                  <span className="ml-auto shrink-0 pl-3 text-xs font-normal tracking-normal text-zinc-400 normal-case">
                    {groupSelectedCount > 0
                      ? `${groupSelectedCount}/${groupIds.length} selected`
                      : pluralize(groupIds.length, 'sim')}
                  </span>
                </h3>
                <div className="card overflow-hidden">
                  {filteredEntries[group].map((entry, idx) => {
                    const id =
                      entry.type === 'single'
                        ? `single-${entry.sim.id}-${idx}`
                        : `batch-${entry.batchId}-${idx}`;
                    const isLast = idx === filteredEntries[group].length - 1;
                    return (
                      <div key={id} className={!isLast ? 'border-border border-b' : ''}>
                        {entry.type === 'single' ? (
                          <SimRow
                            sim={entry.sim}
                            onDelete={handleDelete}
                            selectable
                            selected={selectedIds.has(entry.sim.id)}
                            onSelectToggle={handleToggleSelection}
                            onTogglePinned={handleTogglePinned}
                            onRerun={handleRerun}
                          />
                        ) : (
                          <BatchGroup
                            entry={entry}
                            onDelete={handleDelete}
                            selectedIds={selectedIds}
                            onBatchSelectToggle={handleToggleSelectionForIds}
                            onRowSelectToggle={handleToggleSelection}
                            onTogglePinned={handleTogglePinned}
                            onRerun={handleRerun}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {selectedIds.size > 0 && (
        <div
          ref={registerBottomBar}
          className="border-border bg-surface/95 fixed bottom-4 left-1/2 z-50 flex w-[min(95vw,760px)] -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur"
        >
          <div className="text-sm text-zinc-200">
            {selectedIds.size} record{selectedIds.size === 1 ? '' : 's'} selected
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.size === 2 && (
              <button
                onClick={() => setCompareIds(Array.from(selectedIds))}
                disabled={bulkDeleting || bulkPinning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                Compare Selected
              </button>
            )}
            <button
              onClick={() => handleBulkPin(true)}
              disabled={bulkDeleting || bulkPinning}
              className="border-gold/30 text-gold hover:bg-gold/10 rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50"
            >
              {bulkPinning ? 'Pinning...' : 'Pin Selected'}
            </button>
            <button
              onClick={() => handleBulkPin(false)}
              disabled={bulkDeleting || bulkPinning}
              className="border-border hover:bg-surface-2 rounded-lg border px-3 py-1.5 text-xs text-zinc-300 disabled:opacity-50"
            >
              {bulkPinning ? 'Updating...' : 'Unpin Selected'}
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              disabled={bulkDeleting || bulkPinning}
              className="border-border hover:bg-surface-2 rounded-lg border px-3 py-1.5 text-xs text-zinc-300 disabled:opacity-50"
            >
              Cancel Selection
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={bulkDeleting || bulkPinning}
              className="inline-flex items-center gap-2 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/25 disabled:opacity-50"
            >
              {bulkDeleting && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-red-200/40 border-t-red-300" />
              )}
              Delete Selected
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

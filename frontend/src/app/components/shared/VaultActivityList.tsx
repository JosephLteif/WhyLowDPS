'use client';

import { Check, Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getHighestRaidDifficulty,
  type WeeklyVaultMythicRun,
  type WeeklyVaultRaidBoss,
} from '../../lib/character-panel-utils';
import { placeTooltip } from '../../lib/tooltip-position';
import { RAID_DIFFICULTY_LABELS, RAID_DIFFICULTY_TEXT } from './raid-difficulty';

const MAX_ITEMS = 12;

type VaultActivityListProps = {
  maxItems?: number;
  children: ReactNode;
  className?: string;
  label?: string;
} & (
  | { kind: 'mythic'; items: WeeklyVaultMythicRun[] }
  | { kind: 'raid'; items: WeeklyVaultRaidBoss[]; displayItems?: WeeklyVaultRaidBoss[] }
);

function MythicRuns({ runs }: { runs: WeeklyVaultMythicRun[] }) {
  if (runs.length === 0) return <p>No dungeons finished this week.</p>;
  return (
    <>
      <p className="mb-1.5 font-semibold text-white">
        {runs.length === 1 ? 'Best run this week' : `Best ${runs.length} runs this week`}
      </p>
      <ul className="space-y-1">
        {runs.map((run) => (
          <li key={run.id} data-vault-activity-item className="flex justify-between gap-6">
            <span className="min-w-0 truncate">{run.dungeon}</span>
            <span className="font-semibold text-white tabular-nums">+{run.level}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function RaidBosses({ bosses }: { bosses: WeeklyVaultRaidBoss[] }) {
  if (bosses.length === 0) return <p>No raid bosses killed this week.</p>;
  const raids = new Map<string, WeeklyVaultRaidBoss[]>();
  for (const boss of bosses.slice(0, MAX_ITEMS)) {
    raids.set(boss.raid, [...(raids.get(boss.raid) ?? []), boss]);
  }
  const hidden = bosses.length - MAX_ITEMS;

  return (
    <>
      <div className={`grid gap-x-8 gap-y-3 ${raids.size > 1 ? 'sm:grid-cols-[auto_auto]' : ''}`}>
        {Array.from(raids, ([raid, raidBosses]) => (
          <div key={raid} className="min-w-0">
            <p className="mb-1.5 truncate font-semibold text-white">{raid}</p>
            <ul className="space-y-1">
              {raidBosses.map((boss) => {
                const difficulty = getHighestRaidDifficulty(boss.difficulties);
                const Icon = boss.killedThisWeek ? Check : Circle;
                return (
                  <li
                    key={boss.key}
                    data-vault-activity-item
                    className={`flex min-w-0 items-center gap-1.5 ${boss.killedThisWeek ? 'text-white' : 'text-zinc-400'}`}
                  >
                    <Icon
                      className={`h-3 w-3 shrink-0 ${boss.killedThisWeek ? 'text-emerald-300' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 truncate">{boss.boss}</span>
                    {difficulty ? (
                      <span className={`ml-auto shrink-0 pl-4 ${RAID_DIFFICULTY_TEXT[difficulty]}`}>
                        {RAID_DIFFICULTY_LABELS[difficulty]}
                      </span>
                    ) : null}
                    <span className="sr-only">
                      {boss.killedThisWeek ? 'killed this week' : 'not killed this week'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {hidden > 0 ? <p className="mt-1.5 text-zinc-400">+{hidden} more</p> : null}
    </>
  );
}

/** Wraps a vault slot and shows what counts towards it in a tooltip. */
export default function VaultActivityList(props: VaultActivityListProps) {
  const { kind, children, className = '', label, maxItems = MAX_ITEMS } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const isMythic = kind === 'mythic';

  useLayoutEffect(() => {
    if (!open || !rootRef.current || !bubbleRef.current) return;
    // Mythic+ sits below Raid, so its tooltip opens downwards and leaves the raid row visible.
    placeTooltip(
      bubbleRef.current,
      rootRef.current.getBoundingClientRect(),
      isMythic ? 'bottom' : 'top'
    );
  });

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      data-vault-activity={kind}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      aria-describedby={open ? tooltipId : undefined}
      aria-label={`Show ${label ? `${label} ` : ''}${isMythic ? 'dungeon run' : 'raid boss kill'} details for this week`}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch') setOpen(false);
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setOpen((current) => !current);
        }
      }}
      className={`min-w-0 ${className}`.trim()}
    >
      {children}
      {open
        ? createPortal(
            <div
              ref={bubbleRef}
              id={tooltipId}
              role="tooltip"
              data-vault-activity-panel
              className="app-tooltip max-w-[min(34rem,calc(100vw-1rem))] px-3 py-2.5"
            >
              {props.kind === 'mythic' ? (
                <MythicRuns
                  runs={[...props.items].sort((a, b) => b.level - a.level).slice(0, maxItems)}
                />
              ) : (
                <RaidBosses bosses={props.displayItems ?? props.items} />
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

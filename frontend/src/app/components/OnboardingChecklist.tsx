'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Circle, Database, KeyRound, Play, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseCharacterInfo } from '@/lib/simc-parser';
import { listCharacterProfiles, listSims } from '../lib/api';
import { fetchReadiness } from '../lib/readiness';
import { useAuth } from './AuthContext';
import { useSimContext } from './SimContext';
import { SAMPLE_CHARACTER_SIMC } from '../lib/sample-character';

type ChecklistState = {
  dataReady: boolean;
  credentialsReady: boolean;
  profileReady: boolean;
  simulationReady: boolean;
};

/** A failed or cancelled sim does not finish the setup. */
const hasFinishedSim = (sims: Array<{ status?: string }>) =>
  sims.some((sim) => sim.status === 'done');

const EMPTY_STATE: ChecklistState = {
  dataReady: false,
  credentialsReady: false,
  profileReady: false,
  simulationReady: false,
};

export default function OnboardingChecklist() {
  const { lightMode } = useAuth();
  const { simcInput, setSimcInput } = useSimContext();
  const hasCharacter = useMemo(
    () => parseCharacterInfo(simcInput || '')?.kind === 'character',
    [simcInput]
  );
  const router = useRouter();
  const [state, setState] = useState<ChecklistState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (lightMode) {
      const sims = await listSims().catch(() => []);
      setState({
        dataReady: true,
        credentialsReady: true,
        profileReady: false,
        simulationReady: hasFinishedSim(sims),
      });
      setLoading(false);
      return;
    }
    try {
      const [readiness, profiles, sims] = await Promise.all([
        fetchReadiness().catch(() => null),
        listCharacterProfiles().catch(() => []),
        listSims().catch(() => []),
      ]);
      setState({
        dataReady: Boolean(
          readiness &&
          readiness.data.required_missing === 0 &&
          ['ready', 'degraded'].includes(readiness.data.status)
        ),
        credentialsReady: Boolean(readiness?.credentials.configured),
        profileReady: profiles.length > 0,
        simulationReady: hasFinishedSim(sims),
      });
    } finally {
      setLoading(false);
    }
  }, [lightMode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const items = lightMode
    ? [
        {
          done: state.dataReady,
          label: 'Game data is ready',
          href: '/quick-sim',
          icon: Database,
        },
        {
          done: hasCharacter || state.simulationReady,
          label: 'Import your character',
          href: '/top-gear',
          icon: UserRound,
        },
        {
          done: state.simulationReady,
          label: 'Run your first simulation',
          href: '/quick-sim',
          icon: Play,
        },
      ]
    : [
        {
          done: state.dataReady,
          label: 'Game data is ready',
          href: '/settings?tab=data',
          icon: Database,
        },
        {
          done: state.credentialsReady,
          label: 'Add Blizzard API credentials',
          href: '/settings?tab=integrations',
          icon: KeyRound,
        },
        {
          done: state.profileReady,
          label: 'Import your character',
          href: '/top-gear',
          icon: UserRound,
        },
        {
          done: state.simulationReady,
          label: 'Run your first simulation',
          href: '/quick-sim',
          icon: Play,
        },
      ];

  const completed = items.filter((item) => item.done).length;
  if (loading || completed === items.length) return null;

  return (
    <section className="card border-gold/20 bg-gold/[0.03] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Finish setting up WhyLowDPS</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {completed} of {items.length} steps complete.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="text-xs font-semibold text-zinc-400 hover:text-white"
        >
          Refresh status
        </button>
      </div>
      {!state.simulationReady && !hasCharacter && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/top-gear"
            className="rounded-lg bg-gold px-3 py-2 text-sm font-semibold text-black transition-colors hover:bg-gold-light"
          >
            Import my character
          </Link>
          <button
            type="button"
            onClick={() => {
              setSimcInput(SAMPLE_CHARACTER_SIMC);
              router.push('/top-gear');
            }}
            className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500"
          >
            Try a sample character
          </button>
        </div>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {items.map(({ done, label, href, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            className="flex items-center gap-2 rounded-lg border border-border bg-surface-2/70 px-3 py-2.5 text-sm transition-colors hover:border-gold/30 hover:bg-surface-2"
          >
            {done ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-zinc-400" />
            )}
            <Icon className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={1.8} />
            <span className={done ? 'text-zinc-400 line-through' : 'text-zinc-200'}>{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

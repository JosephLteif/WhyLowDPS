'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useSimContext } from './SimContext';
import { summarizeFight } from '../lib/setup-summary';
import { API_URL } from '../lib/api';

/**
 * Wraps the fight controls so several fights can be simmed in one run. Once a fight is added, only
 * the added ones are simmed, so the list goes above the controls and says so.
 */
export default function ScenarioBuilder({ children }: { children: ReactNode }) {
  const {
    scenarios,
    addScenario,
    removeScenario,
    clearScenarios,
    fightStyle,
    targetCount,
    fightLength,
  } = useSimContext();
  const [maxScenarios, setMaxScenarios] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/config`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => setMaxScenarios(data.max_scenarios ?? 10))
      .catch(() => setMaxScenarios(10))
      .finally(() => setLoaded(true));
  }, []);

  const comparing = scenarios.length > 0;
  const current = summarizeFight({ fightStyle, targetCount, fightLength });
  const alreadyAdded = scenarios.some((scenario) => summarizeFight(scenario) === current);
  const full = scenarios.length >= maxScenarios;

  return (
    <div className="space-y-4">
      {comparing && (
        <>
          <div className="border-gold/30 bg-gold/[0.06] rounded-lg border px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="text-sm font-semibold text-zinc-100" role="status">
                {scenarios.length === 1
                  ? 'This run sims only this fight'
                  : `This run sims these ${scenarios.length} fights`}
              </p>
              <button
                type="button"
                onClick={clearScenarios}
                className="text-sm text-zinc-300 underline underline-offset-2 transition-colors hover:text-white"
              >
                Clear all
              </button>
            </div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {scenarios.map((scenario) => {
                const label = summarizeFight(scenario);
                return (
                  <li
                    key={scenario.id}
                    className="border-border bg-surface-2 flex min-h-9 items-center rounded-lg border pl-3 text-sm text-zinc-100"
                  >
                    {label}
                    <button
                      type="button"
                      onClick={() => removeScenario(scenario.id)}
                      aria-label={`Remove ${label}`}
                      className="flex h-9 w-9 items-center justify-center text-zinc-300 transition-colors hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-base font-medium text-zinc-100">Add another fight</p>
        </>
      )}

      {children}

      {loaded && maxScenarios > 0 && (
        <div className="border-border/70 flex flex-wrap items-center gap-3 border-t pt-4">
          <button
            type="button"
            onClick={addScenario}
            disabled={full || alreadyAdded}
            className="btn-sm-accent disabled:border-border disabled:bg-surface-2 min-h-9 disabled:cursor-not-allowed disabled:text-zinc-400"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
            Add this fight
          </button>
          <p className="text-sm text-zinc-300">
            {full
              ? `You can compare up to ${maxScenarios} fights.`
              : alreadyAdded
                ? 'This fight is in the list. Change something above to add another.'
                : comparing
                  ? 'Not in this run until you add it.'
                  : 'Add two or more fights to compare them in one run.'}
          </p>
        </div>
      )}
    </div>
  );
}

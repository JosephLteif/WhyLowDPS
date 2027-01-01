import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSimContext } from '../components/SimContext';
import { useAuth } from '../components/AuthContext';
import { API_URL, fetchJson, isDesktop } from './api';
import { createUuid } from './uuid';
import type { CharacterStatisticsPayload } from './character-domain-types';
import type { FightScenario } from './types';
import { storeScenarioSiblings, clearScenarioSiblings } from './scenario-siblings';
import { simResultHref } from './routes';
import { simulationTypeRoute } from './simulation-routes';
import { trackSimulations } from './sim-tracking';
import { buildFightStylePayload } from './fight-style';
import { SIM_PRECISION } from './sim-performance';
import { effectiveRotation } from './rotation';
import { normalizeLiveCharacterStats } from './stat-snapshot';
import { DEFAULT_SIM_IDLE_TIMEOUT_SECONDS, DEFAULT_SIM_TIMEOUT_SECONDS } from './sim-timeout';
import {
  buildCurrentReturnUrl,
  registerSimReturnTarget,
  registerSimReturnTargets,
  resolveSimAgainNavigation,
} from './sim-return';
import { useNotifications } from '../components/shared/NotificationSystem';

interface UseSimSubmitOptions {
  /** API endpoint path, e.g. "/api/sim" */
  endpoint: string;
  /**
   * Build per-page payload fields (merged into the shared payload).
   * Return null to abort submission.
   */
  buildPayload: () => Record<string, unknown> | Promise<Record<string, unknown> | null> | null;
  /** Optional pre-submit validation. Return an error string to abort. */
  validate?: () => string | null;
  /** Optional Sim Again metadata for restoring page-local state. */
  simAgain?: {
    pageKey?: string;
    returnUrl?: string;
    captureState?: () => unknown;
  };
}

export type SimSubmitOptions = {
  threadsOverride?: number;
  /** Extra fields for this one launch. */
  payload?: Record<string, unknown>;
};


export interface ScenarioSubmissionFailure {
  scenario: FightScenario;
  error: string;
}

export interface ScenarioSubmissionStatus {
  submitted: Array<{
    id: string;
    fightStyle: string;
    targetCount: number;
    fightLength: number;
  }>;
  failed: ScenarioSubmissionFailure[];
}

function submissionErrorMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message.trim()) return reason.message;
  if (typeof reason === 'string' && reason.trim()) return reason;
  return 'Failed to submit this scenario.';
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function normalizeRealm(realm: string): string {
  return realm
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[\s_-]+/g, '');
}

function extractSimcIdentity(
  simcInput: string
): { name: string; realm: string; region: string } | null {
  const lines = simcInput.split(/\r?\n/);
  let name = '';
  let realm = '';
  let region = 'us';

  const classLine = /^([a-z_][a-z0-9_]*)\s*=\s*"?([^"\s,]+)"?/i;
  const armoryLine = /^armory\s*=\s*([^,\s]+)\s*,\s*([^,\s]+)\s*,\s*([^,\s]+)\s*$/i;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const armory = line.match(armoryLine);
    if (armory) {
      region = armory[1].toLowerCase();
      realm = armory[2];
      name = armory[3];
      break;
    }

    if (!name) {
      const cls = line.match(classLine);
      if (
        cls &&
        !['server', 'region', 'spec', 'talents', 'level', 'race', 'role'].includes(
          cls[1].toLowerCase()
        )
      )
        name = cls[2];
    }
    if (!realm && line.toLowerCase().startsWith('server=')) {
      realm = line.slice(7).trim().replace(/^"|"$/g, '');
    }
    if (line.toLowerCase().startsWith('region=')) {
      region = line.slice(7).trim().replace(/^"|"$/g, '').toLowerCase() || 'us';
    }
  }

  if (!name || !realm) return null;
  return { name, realm, region };
}

async function emitDesktopTrackedSims(
  sims: Array<{ id: string; sim_type?: string; player_name?: string }>
): Promise<void> {
  if (!isDesktop || sims.length === 0) return;
  try {
    const eventApi = (await import('@tauri-apps/api/event')) as {
      emit: (event: string, payload?: unknown) => Promise<void>;
    };
    await eventApi.emit('whylowdps-track-sims', { sims });
  } catch {
    // Desktop tracking signal is best effort.
  }
}

export function useSimSubmit({ endpoint, buildPayload, validate, simAgain }: UseSimSubmitOptions) {
  const router = useRouter();
  const { notify } = useNotifications();
  const { lightMode } = useAuth();
  const {
    simcInput,
    fightStyle,
    threads,
    simTimeoutSeconds,
    simIdleTimeoutSeconds,
    selectedTalent,
    targetCount,
    fightLength,
    customApl,
    rotation,
    simcChannel,
    includeTimeline,
    externalBuffChaosBrand,
    externalBuffMysticTouch,
    externalBuffSkyfury,
    externalBuffPowerInfusion,
    externalBuffBlessingOfBronze,
    externalBuffAugmentation,
    raidBuffBloodlust,
    raidBuffArcaneIntellect,
    raidBuffPowerWordFortitude,
    raidBuffMarkOfTheWild,
    raidBuffBattleShout,
    raidBuffHuntersMark,
    raidBuffBleeding,
    consumableFlask,
    consumableFood,
    consumablePotion,
    consumableAugmentation,
    consumableTemporaryEnchant,
    simcHeader,
    simcBasePlayer,
    simcRaidActors,
    simcPostCombos,
    simcFooter,
    scenarios,
    removeScenario,
    clearScenarios,
  } = useSimContext();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState<ScenarioSubmissionStatus | null>(null);

  // An error about the old export must not stay next to a new one.
  useEffect(() => {
    setError('');
  }, [simcInput]);

  const autoLinkJobToCharacter = useCallback(
    async (jobId: string) => {
      if (lightMode) return;
      const identity = extractSimcIdentity(simcInput);
      if (!identity) return;

      try {
        const data = await fetchJson<{
          characters: Array<{ name: string; realm: string; region: string }>;
        }>(`${API_URL}/api/bnet/user/characters`);
        const characters = Array.isArray(data as unknown)
          ? (data as unknown as Array<{ name: string; realm: string; region: string }>)
          : data?.characters || [];

        const match = characters.find((c) => {
          return (
            normalizeName(c.name) === normalizeName(identity.name) &&
            normalizeRealm(c.realm) === normalizeRealm(identity.realm) &&
            (c.region || '').toLowerCase() === identity.region.toLowerCase()
          );
        });

        if (!match) return;

        await fetchJson(`${API_URL}/api/sim/${jobId}/link`, {
          method: 'POST',
          body: JSON.stringify({
            name: match.name,
            realm: match.realm,
            region: match.region,
          }),
        });
      } catch {
        // Keep job unlinked when roster is unavailable/not authenticated.
      }
    },
    [lightMode, simcInput]
  );

  const fetchBaselineLiveStats = useCallback(async () => {
    if (lightMode) return null;
    const identity = extractSimcIdentity(simcInput);
    if (!identity) return null;

    try {
      const stats = await fetchJson<CharacterStatisticsPayload>(
        `${API_URL}/api/blizzard/character/${encodeURIComponent(identity.realm.toLowerCase())}/${encodeURIComponent(identity.name.toLowerCase())}/statistics?region=${encodeURIComponent(identity.region.toLowerCase())}`
      );
      return normalizeLiveCharacterStats(stats);
    } catch {
      return null;
    }
  }, [lightMode, simcInput]);

  const submit = useCallback(
    async ({ threadsOverride, payload }: SimSubmitOptions = {}) => {
      setError('');
      setSubmissionStatus(null);

      if (validate) {
        const err = validate();
        if (err) {
          setError(err);
          return;
        }
      }

      const pagePayload = await buildPayload();
      if (pagePayload === null) return;
      const isConsumableMatrix = pagePayload.sim_type === 'consumable_matrix';
      const hasConsumableMatrixConfig = [
        pagePayload.consumable_matrix_flasks,
        pagePayload.consumable_matrix_foods,
        pagePayload.consumable_matrix_potions,
        pagePayload.consumable_matrix_augmentations,
        pagePayload.consumable_matrix_temporary_enchants,
      ].some(Array.isArray);
      const shouldSendSingleConsumables = !isConsumableMatrix && !hasConsumableMatrixConfig;
      let simAgainTarget: { returnUrl: string; pageKey?: string; state?: unknown } | null = null;
      if (typeof window !== 'undefined') {
        const returnUrl = (simAgain?.returnUrl || buildCurrentReturnUrl()).trim();
        const pageKey = simAgain?.pageKey?.trim();
        let state: unknown = undefined;
        if (simAgain?.captureState) {
          try {
            state = simAgain.captureState();
          } catch {
            state = undefined;
          }
        }
        if (returnUrl) {
          simAgainTarget = {
            returnUrl,
            ...(pageKey ? { pageKey } : {}),
            ...(state !== undefined ? { state } : {}),
          };
        }
      }

      setSubmitting(true);
      clearScenarioSiblings();

      try {
        const configs: FightScenario[] =
          scenarios.length > 0 ? scenarios : [{ id: '', fightStyle, targetCount, fightLength }];

        const batchId = scenarios.length > 0 ? createUuid() : undefined;
        const chosenRotation = effectiveRotation(rotation, simcInput);
        const baselineLiveStats = await fetchBaselineLiveStats();

        const sharedPayload = {
          ...pagePayload,
          ...payload,
          ...SIM_PRECISION,
          threads: threadsOverride ?? threads,
          sim_timeout_seconds: simTimeoutSeconds ?? DEFAULT_SIM_TIMEOUT_SECONDS,
          sim_idle_timeout_seconds: simIdleTimeoutSeconds ?? DEFAULT_SIM_IDLE_TIMEOUT_SECONDS,
          simc_channel: simcChannel || 'bundled',
          ...(batchId ? { batch_id: batchId } : {}),
          ...(selectedTalent ? { talents: selectedTalent } : {}),
          ...(customApl ? { custom_apl: customApl } : {}),
          ...(chosenRotation ? { rotation: chosenRotation } : {}),
          ...(simcHeader ? { simc_header: simcHeader } : {}),
          ...(simcBasePlayer ? { simc_base_player: simcBasePlayer } : {}),
          ...(simcRaidActors ? { simc_raid_actors: simcRaidActors } : {}),
          ...(simcPostCombos ? { simc_post_combos: simcPostCombos } : {}),
          ...(simcFooter ? { simc_footer: simcFooter } : {}),
          ...(includeTimeline ? { include_timeline: true } : { include_timeline: false }),
          ...(externalBuffChaosBrand ? { external_buff_chaos_brand: true } : {}),
          ...(externalBuffMysticTouch ? { external_buff_mystic_touch: true } : {}),
          ...(externalBuffSkyfury ? { external_buff_skyfury: true } : {}),
          ...(externalBuffPowerInfusion ? { external_buff_power_infusion: true } : {}),
          ...(externalBuffBlessingOfBronze ? { external_buff_blessing_of_bronze: true } : {}),
          ...(externalBuffAugmentation ? { external_buff_augmentation: true } : {}),
          raid_buff_customized: true,
          raid_buff_bloodlust: raidBuffBloodlust,
          raid_buff_arcane_intellect: raidBuffArcaneIntellect,
          raid_buff_power_word_fortitude: raidBuffPowerWordFortitude,
          raid_buff_mark_of_the_wild: raidBuffMarkOfTheWild,
          raid_buff_battle_shout: raidBuffBattleShout,
          raid_buff_hunters_mark: raidBuffHuntersMark,
          raid_buff_bleeding: raidBuffBleeding,
          // Every page shows the consumable selectors, so None has to mean None. Without this flag
          // SimC fills empty categories with its own defaults. The matrix sets its own baseline.
          ...(!isConsumableMatrix ? { consumables_customized: true } : {}),
          ...(shouldSendSingleConsumables && consumableFlask.trim()
            ? { consumable_flask: consumableFlask.trim() }
            : {}),
          ...(shouldSendSingleConsumables && consumableFood.trim()
            ? { consumable_food: consumableFood.trim() }
            : {}),
          ...(shouldSendSingleConsumables && consumablePotion.trim()
            ? { consumable_potion: consumablePotion.trim() }
            : {}),
          ...(shouldSendSingleConsumables && consumableAugmentation.trim()
            ? { consumable_augmentation: consumableAugmentation.trim() }
            : {}),
          ...(shouldSendSingleConsumables && consumableTemporaryEnchant.trim()
            ? { consumable_temporary_enchant: consumableTemporaryEnchant.trim() }
            : {}),
          ...(baselineLiveStats ? { baseline_live_stats: baselineLiveStats } : {}),
        };

        const results = await Promise.allSettled(
          configs.map(async (config) => {
            return fetchJson<any>(`${API_URL}${endpoint}`, {
              method: 'POST',
              timeoutMs: 120_000,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...sharedPayload,
                fight_style: config.fightStyle,
                ...buildFightStylePayload(
                  config.fightStyle,
                  config.targetCount,
                  config.fightLength
                ),
              }),
            });
          })
        );
        const identity = extractSimcIdentity(simcInput);
        const simType =
          typeof pagePayload.sim_type === 'string' && pagePayload.sim_type.trim().length > 0
            ? pagePayload.sim_type
            : undefined;

        if (scenarios.length === 0) {
          const r = results[0];
          if (r.status === 'fulfilled' && typeof r.value?.id === 'string' && r.value.id.trim()) {
            trackSimulations([{ id: r.value.id, simType, playerName: identity?.name }]);
            if (simAgainTarget) {
              registerSimReturnTarget(r.value.id, simAgainTarget);
            }
            await emitDesktopTrackedSims([
              { id: r.value.id, sim_type: simType, player_name: identity?.name },
            ]);
            void autoLinkJobToCharacter(r.value.id);
            router.push(simResultHref(r.value.id));
          } else {
            throw r.status === 'rejected'
              ? r.reason
              : new Error('The server did not return a simulation ID.');
          }
        } else {
          const submitted = configs
            .map((config, i) => {
              const r = results[i];
              return r.status === 'fulfilled' &&
                typeof r.value?.id === 'string' &&
                r.value.id.trim()
                ? {
                    id: r.value.id,
                    fightStyle: config.fightStyle,
                    targetCount: config.targetCount,
                    fightLength: config.fightLength,
                  }
                : null;
            })
            .filter((s): s is NonNullable<typeof s> => s !== null);
          const failed = configs
            .map((config, i) => {
              const r = results[i];
              if (
                r.status === 'fulfilled' &&
                typeof r.value?.id === 'string' &&
                r.value.id.trim()
              ) {
                return null;
              }
              return {
                scenario: config,
                error:
                  r.status === 'rejected'
                    ? submissionErrorMessage(r.reason)
                    : 'The server did not return a simulation ID.',
              } satisfies ScenarioSubmissionFailure;
            })
            .filter((failure): failure is ScenarioSubmissionFailure => failure !== null);

          if (submitted.length > 0) {
            trackSimulations(
              submitted.map((s) => ({
                id: s.id,
                simType,
                playerName: identity?.name,
              }))
            );
            if (simAgainTarget) {
              registerSimReturnTargets(
                submitted.map((s) => s.id),
                simAgainTarget
              );
            }
            await emitDesktopTrackedSims(
              submitted.map((s) => ({
                id: s.id,
                sim_type: simType,
                player_name: identity?.name,
              }))
            );
            submitted.forEach((s) => {
              void autoLinkJobToCharacter(s.id);
            });
            storeScenarioSiblings(submitted);
            setSubmissionStatus({ submitted, failed });

            // Keep failed definitions in the shared form state so a retry only
            // resubmits scenarios that did not receive a job ID.
            configs.forEach((config, index) => {
              const result = results[index];
              if (
                result.status === 'fulfilled' &&
                typeof result.value?.id === 'string' &&
                result.value.id.trim()
              ) {
                removeScenario(config.id);
              }
            });

            const firstSubmittedId = submitted[0].id;
            if (failed.length > 0) {
              const failedCount = failed.length;
              const retry = () => {
                const returnUrl =
                  resolveSimAgainNavigation(firstSubmittedId) ||
                  simAgainTarget?.returnUrl ||
                  simulationTypeRoute(simType);
                if (returnUrl) router.push(returnUrl);
              };
              notify({
                title: `${failedCount} scenario${failedCount === 1 ? '' : 's'} failed to submit`,
                description: `${submitted.length} scenario${submitted.length === 1 ? '' : 's'} started. Failed: ${failed
                  .map((failure) => failure.error)
                  .join(
                    ' · '
                  )} Retry the remaining scenario${failedCount === 1 ? '' : 's'} from the original setup.`,
                variant: 'warning',
                durationMs: 12000,
                action: { label: 'Retry failed', onClick: retry },
                dedupeKey: `scenario-submit:${firstSubmittedId}`,
              });
            } else {
              clearScenarios();
            }
            router.push(simResultHref(firstSubmittedId));
          } else {
            setSubmissionStatus({ submitted: [], failed });
            throw new Error(
              failed.length === 1
                ? `Scenario submission failed: ${failed[0].error}`
                : `All ${failed.length} scenario submissions failed: ${failed
                    .map((failure) => failure.error)
                    .join(' · ')}`
            );
          }
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Couldn't start the sim. Try again.");
      } finally {
        setSubmitting(false);
      }
    },
    [
      endpoint,
      buildPayload,
      validate,
      router,
      fightStyle,
      threads,
      selectedTalent,
      targetCount,
      fightLength,
      customApl,
      rotation,
      simcChannel,
      includeTimeline,
      externalBuffChaosBrand,
      externalBuffMysticTouch,
      externalBuffSkyfury,
      externalBuffPowerInfusion,
      externalBuffBlessingOfBronze,
      externalBuffAugmentation,
      raidBuffBloodlust,
      raidBuffArcaneIntellect,
      raidBuffPowerWordFortitude,
      raidBuffMarkOfTheWild,
      raidBuffBattleShout,
      raidBuffHuntersMark,
      raidBuffBleeding,
      consumableFlask,
      consumableFood,
      consumablePotion,
      consumableAugmentation,
      consumableTemporaryEnchant,
      simcHeader,
      simcBasePlayer,
      simcRaidActors,
      simcPostCombos,
      simcFooter,
      scenarios,
      removeScenario,
      clearScenarios,
      autoLinkJobToCharacter,
      fetchBaselineLiveStats,
      simAgain,
      simcInput,
      simTimeoutSeconds,
      simIdleTimeoutSeconds,
      notify,
    ]
  );

  const buttonLabel = useCallback(
    (defaultLabel: string) =>
      scenarios.length > 0
        ? `Run ${scenarios.length} Scenario${scenarios.length > 1 ? 's' : ''}`
        : defaultLabel,
    [scenarios.length]
  );

  return { submit, submitting, error, setError, buttonLabel, submissionStatus };
}

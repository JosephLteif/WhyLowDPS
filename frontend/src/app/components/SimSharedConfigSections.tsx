'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock3,
  Download,
  Loader2,
  Map,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSimContext } from './SimContext';
import ScenarioBuilder from './ScenarioBuilder';
import { CLASS_COLORS, specDisplayName } from '../lib/types';
import type { PullInfo } from '@/lib/simc-parser';
import {
  isOlderWowVersion,
  normalizeWowVersion,
  parseCharacterInfo,
} from '@/lib/simc-parser';
import { getCurrentWowPatch } from '../lib/wow-season-content';
import { useGameContext } from '../lib/useGameContext';
import { characterHref } from '../lib/routes';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import { useConsumableOptions } from '../lib/useConsumableOptions';
import { getAllAppDefaultOptions, getCharacterDefaultsKeyFromSimcInput } from '../lib/default-options';
import FightControls from './shared/FightControls';
import ToggleOptionCard from './shared/ToggleOptionCard';
import ConsumablesAndBuffsControls from './shared/ConsumablesAndBuffsControls';
import SetupSection from './shared/SetupSection';
import WowIcon from './shared/WowIcon';
import { summarizeConsumables, summarizeFight } from '../lib/setup-summary';
import Switch, { SwitchTrack } from './shared/Switch';

const EXPERT_TABS = [
  {
    key: 'header',
    label: 'Header',
    desc: 'Injected before the base actor. Use for global options and initial overrides.',
  },
  {
    key: 'base_player',
    label: 'Base Player',
    desc: 'Injected after the base actor definition. Use for custom APL (actions=...) or player-specific overrides.',
  },
  {
    key: 'raid_actors',
    label: 'Raid Actors',
    desc: 'Extremely experimental! Adds additional raid actors. Disables single_actor_batch when used.',
  },
  {
    key: 'post_combos',
    label: 'Post Combos',
    desc: 'Injected after all profileset combinations. Use for additional actors after gear combos.',
  },
  {
    key: 'footer',
    label: 'Footer',
    desc: 'Injected at the very end. Use for dungeon routes, fight overrides, or custom enemy configs.',
  },
] as const;

type ExpertTabKey = (typeof EXPERT_TABS)[number]['key'];

/** SimC writes names in lower case with underscores, e.g. `night_elf`. */
function readable(value: string | null): string | null {
  return value && value.replace(/_/g, ' ').replace(/(^|[\s/])([a-z])/g, (match) => match.toUpperCase());
}

export function CharacterInfoBar({
  info,
  changing = false,
  onToggleChange,
}: {
  info: {
    className: string;
    name: string;
    spec: string;
    level: string | null;
    race: string | null;
    region: string | null;
    server: string | null;
    role: string | null;
    professions: string | null;
    lootSpec: string | null;
    addonVersion: string | null;
    wowVersion: string | null;
    requiresVersion: string | null;
    talentsCount: number;
    savedLoadouts: number;
    checksum: string | null;
  };
  /** True while the export below the bar is open for editing. */
  changing?: boolean;
  onToggleChange?: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();
  const profileUrl =
    info.region && info.server && info.name
      ? characterHref(info.region, info.server, info.name)
      : null;

  const classToken = info.className.toLowerCase().replace(/[^a-z]/g, '');
  const classColor = CLASS_COLORS[classToken] || '#fff';
  const gameContext = useGameContext();
  const currentWowPatch =
    normalizeWowVersion(gameContext?.source?.raidbots_build) || getCurrentWowPatch();
  const hasOldPatch = isOlderWowVersion(info.wowVersion, currentWowPatch);
  const oldPatchMessage = hasOldPatch
    ? `This SimC export is from WoW ${info.wowVersion}. Current supported patch: ${currentWowPatch}.`
    : undefined;
  const realm = [info.server, info.region?.toUpperCase()].filter(Boolean).join(' ');
  const details = [
    ['Race', readable(info.race)],
    ['Role', readable(info.role)],
    ['Loot spec', readable(info.lootSpec)],
    ['Professions', readable(info.professions)],
    ['Talent builds', String(info.talentsCount)],
    ['Saved loadouts', String(info.savedLoadouts)],
    ['WoW version', info.wowVersion],
    ['Addon version', info.addonVersion],
    ['Checksum', info.checksum],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const quietButton =
    'rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/5 hover:text-white';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3.5">
          <WowIcon
            icon={`classicon_${classToken}`}
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-md border-2 object-cover"
            style={{ borderColor: classColor }}
          />
          <div className="min-w-0">
            <p className="truncate text-lg leading-tight font-semibold text-white">{info.name}</p>
            <p className="text-sm text-zinc-300">
              {info.level && `Level ${info.level} `}
              <span className="capitalize" style={{ color: classColor }}>
                {specDisplayName(info.spec)} {info.className}
              </span>
              {realm && <span className="text-zinc-400">, {realm}</span>}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {hasOldPatch && (
            <span
              role="status"
              title={oldPatchMessage}
              aria-label={oldPatchMessage}
              className="mr-1 inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/15 px-2 py-1 text-xs font-semibold text-red-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.5} />
              Old patch
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowDetails((shown) => !shown)}
            aria-expanded={showDetails}
            aria-controls={detailsId}
            className={quietButton}
          >
            {showDetails ? 'Hide details' : 'Details'}
          </button>
          {profileUrl && (
            <Link href={profileUrl} className={quietButton}>
              Profile
            </Link>
          )}
          {onToggleChange && (
            <button
              type="button"
              onClick={onToggleChange}
              aria-expanded={changing}
              className="border-border bg-surface-2 ml-1 rounded-lg border px-3 py-1.5 text-xs font-semibold text-zinc-100 transition-colors hover:border-zinc-500"
            >
              {changing ? 'Done' : 'Change character'}
            </button>
          )}
        </div>
      </div>

      <dl
        id={detailsId}
        hidden={!showDetails}
        className="border-border/70 mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-3 lg:grid-cols-5 [&[hidden]]:hidden"
      >
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="text-sm break-words text-zinc-100">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function DungeonInfoBar({
  info,
  onSave,
  onViewDetails,
  isSaving,
  isAlreadySaved,
  onRemove,
}: {
  info: {
    title: string;
    dungeon: string | null;
    level: string | null;
    maxTime: string | null;
    pullCount: number | null;
    pulls: PullInfo[];
    extras: string[];
  };
  onSave?: () => void;
  onViewDetails?: () => void;
  isSaving?: boolean;
  isAlreadySaved?: boolean;
  /** Go back to a normal boss fight. A saved route stays saved. */
  onRemove?: () => void;
}) {
  const hasBloodlust = info.pulls.some((p) => p.bloodlust);

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl border border-white/5 bg-white/[0.03] transition-all hover:border-white/10 hover:bg-white/[0.05]">
      <div className="flex items-center gap-3 p-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-500/10 bg-sky-500/5 text-sky-400 shadow-inner">
          <Map className="h-5 w-5" strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="truncate text-base font-bold tracking-tight text-white">
                {info.dungeon || 'Unknown Dungeon'}
              </span>
              {info.level && (
                <span className="shrink-0 rounded bg-sky-500/10 px-1.5 py-0.5 tabular-nums text-xs font-bold text-sky-400">
                  +{info.level}
                </span>
              )}
              {hasBloodlust && (
                <span
                  className="shrink-0 rounded bg-red-500/10 px-1.5 py-0.5 text-xs font-semibold text-red-400"
                  title="Route includes Bloodlust/Heroism"
                >
                  BL
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onViewDetails?.();
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs font-bold text-zinc-300 transition-all hover:border-white/20 hover:bg-white/10 hover:text-white"
              >
                View details
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="flex shrink-0 items-center rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs font-bold text-zinc-300 transition-all hover:border-white/20 hover:bg-white/10 hover:text-white"
                >
                  Stop using
                </button>
              )}
              {onSave && (
                <button
                  onClick={onSave}
                  disabled={isSaving || isAlreadySaved}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold transition-all ${
                    isAlreadySaved
                      ? 'cursor-default border-emerald-500/20 bg-emerald-500/5 text-emerald-400/80'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:bg-white/10 hover:text-white disabled:opacity-50'
                  }`}
                >
                  {isSaving ? (
                    <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                  ) : isAlreadySaved ? (
                    <Check className="h-3 w-3" strokeWidth={2} />
                  ) : (
                    <Download className="h-3 w-3" strokeWidth={2} />
                  )}
                  {isAlreadySaved ? 'Saved' : 'Save Route'}
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 truncate text-2xs font-medium text-zinc-400">
            <span>{info.title}</span>
            {info.maxTime && (
              <>
                <span className="mx-0.5 h-1 w-1 rounded-full bg-zinc-700" />
                <span className="flex items-center gap-1">
                  <Clock3 className="h-3 w-3" strokeWidth={2} />
                  {Math.round(Number(info.maxTime) / 60)}m
                </span>
              </>
            )}
            {info.pullCount && (
              <>
                <span className="mx-0.5 h-1 w-1 rounded-full bg-zinc-700" />
                <span>{info.pullCount} Pulls</span>
              </>
            )}
          </div>
        </div>
      </div>

      {info.extras.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/5 bg-black/20 px-4 py-2">
          {info.extras.map((extra) => (
            <span
              key={extra}
              className="text-xs font-semibold text-zinc-400"
            >
              {extra}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function FightSetupOptions() {
  const {
    scenarios,
    simcInput,
    simcFooter,
    fightStyle,
    setFightStyle,
    targetCount,
    setTargetCount,
    fightLength,
    setFightLength,
  } = useSimContext();
  const hasDungeonRouteInput = useMemo(() => {
    const footerInfo = parseCharacterInfo(simcFooter || '');
    if (footerInfo?.kind === 'dungeon') return true;
    const inputInfo = parseCharacterInfo(simcInput || '');
    return inputInfo?.kind === 'dungeon';
  }, [simcInput, simcFooter]);
  const allowedFightStyles = hasDungeonRouteInput
    ? ['DungeonRoute']
    : ['Patchwerk', 'CastingPatchwerk', 'HecticAddCleave', 'CleaveAdd', 'LightMovement', 'HeavyMovement', 'DungeonSlice', 'HelterSkelter'];

  useEffect(() => {
    if (hasDungeonRouteInput) {
      if (fightStyle !== 'DungeonRoute') setFightStyle('DungeonRoute');
      return;
    }
    if (fightStyle === 'DungeonRoute') setFightStyle('Patchwerk');
  }, [hasDungeonRouteInput, fightStyle, setFightStyle]);

  return (
    <SetupSection
      title="Fight"
      summary={summarizeFight({
        fightStyle,
        fightLength,
        targetCount,
        scenarios: scenarios.length,
      })}
      dataTour="fight-setup"
      actions={
        <button
          type="button"
          onClick={() => {
            const defaults = getAllAppDefaultOptions({
              characterKey: getCharacterDefaultsKeyFromSimcInput(simcInput),
            });
            setFightStyle(defaults['fight.fightStyle']);
            setFightLength(defaults['fight.fightLength']);
            setTargetCount(defaults['fight.targetCount']);
          }}
          className="btn-sm"
        >
          Apply defaults
        </button>
      }
    >
      <ScenarioBuilder>
        <FightControls
          fightStyle={fightStyle}
          onFightStyleChange={setFightStyle}
          fightLength={fightLength}
          onFightLengthChange={setFightLength}
          targetCount={targetCount}
          onTargetCountChange={setTargetCount}
          allowedStyles={allowedFightStyles}
        />
      </ScenarioBuilder>
    </SetupSection>
  );
}

export function ConsumablesAndRaidBuffsOptions() {
  const pathname = usePathname();
  const multiSelectAllowed =
    pathname.startsWith('/top-gear') || pathname.startsWith('/analysis/consumable-matrix');
  const {
    simcInput,
    simcFooter,
    customApl,
    externalBuffChaosBrand,
    setExternalBuffChaosBrand,
    externalBuffMysticTouch,
    setExternalBuffMysticTouch,
    externalBuffSkyfury,
    setExternalBuffSkyfury,
    externalBuffPowerInfusion,
    setExternalBuffPowerInfusion,
    raidBuffBloodlust,
    setRaidBuffBloodlust,
    raidBuffArcaneIntellect,
    setRaidBuffArcaneIntellect,
    raidBuffPowerWordFortitude,
    setRaidBuffPowerWordFortitude,
    raidBuffMarkOfTheWild,
    setRaidBuffMarkOfTheWild,
    raidBuffBattleShout,
    setRaidBuffBattleShout,
    raidBuffHuntersMark,
    setRaidBuffHuntersMark,
    raidBuffBleeding,
    setRaidBuffBleeding,
    consumableFlask,
    setConsumableFlask,
    consumableFood,
    setConsumableFood,
    consumablePotion,
    setConsumablePotion,
    consumableAugmentation,
    setConsumableAugmentation,
    consumableTemporaryEnchant,
    setConsumableTemporaryEnchant,
    lockSingleConsumableOptions,
  } = useSimContext();

  const { flasks, foods, potions, augments, tempEnchants, status: optionsStatus } =
    useConsumableOptions();
  const raidBuffBindings = useMemo(
    (): Record<string, { checked: boolean; setChecked: (v: boolean) => void }> => ({
      bloodlust: { checked: raidBuffBloodlust, setChecked: setRaidBuffBloodlust },
      arcane_intellect: { checked: raidBuffArcaneIntellect, setChecked: setRaidBuffArcaneIntellect },
      power_word_fortitude: {
        checked: raidBuffPowerWordFortitude,
        setChecked: setRaidBuffPowerWordFortitude,
      },
      mark_of_the_wild: { checked: raidBuffMarkOfTheWild, setChecked: setRaidBuffMarkOfTheWild },
      battle_shout: { checked: raidBuffBattleShout, setChecked: setRaidBuffBattleShout },
      hunters_mark: { checked: raidBuffHuntersMark, setChecked: setRaidBuffHuntersMark },
      bleeding: { checked: raidBuffBleeding, setChecked: setRaidBuffBleeding },
      mystic_touch: { checked: externalBuffMysticTouch, setChecked: setExternalBuffMysticTouch },
      chaos_brand: { checked: externalBuffChaosBrand, setChecked: setExternalBuffChaosBrand },
      skyfury: { checked: externalBuffSkyfury, setChecked: setExternalBuffSkyfury },
      power_infusion: {
        checked: externalBuffPowerInfusion,
        setChecked: setExternalBuffPowerInfusion,
      },
    }),
    [
      raidBuffBloodlust,
      setRaidBuffBloodlust,
      raidBuffArcaneIntellect,
      setRaidBuffArcaneIntellect,
      raidBuffPowerWordFortitude,
      setRaidBuffPowerWordFortitude,
      raidBuffMarkOfTheWild,
      setRaidBuffMarkOfTheWild,
      raidBuffBattleShout,
      setRaidBuffBattleShout,
      raidBuffHuntersMark,
      setRaidBuffHuntersMark,
      raidBuffBleeding,
      setRaidBuffBleeding,
      externalBuffMysticTouch,
      setExternalBuffMysticTouch,
      externalBuffChaosBrand,
      setExternalBuffChaosBrand,
      externalBuffSkyfury,
      setExternalBuffSkyfury,
      externalBuffPowerInfusion,
      setExternalBuffPowerInfusion,
    ],
  );
  const [buffSource, setBuffSource] = useState<Record<string, 'default' | 'manual' | 'override'>>({});
  const arraysEqual = (a: string[], b: string[]) =>
    a.length === b.length && a.every((v, i) => v === b[i]);
  const readStoredTokens = (key: string): string[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
    } catch {
      return [];
    }
  };
  const [multiConsumableMode, setMultiConsumableMode] = useState(() => {
    try {
      return localStorage.getItem('whylowdps_multi_consumables_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [matrixFlasks, setMatrixFlasks] = useState<string[]>(() => readStoredTokens('whylowdps_matrix_flasks'));
  const [matrixFoods, setMatrixFoods] = useState<string[]>(() => readStoredTokens('whylowdps_matrix_foods'));
  const [matrixPotions, setMatrixPotions] = useState<string[]>(() => readStoredTokens('whylowdps_matrix_potions'));
  const [matrixAugments, setMatrixAugments] = useState<string[]>(() => readStoredTokens('whylowdps_matrix_augments'));
  const [matrixTempEnchants, setMatrixTempEnchants] = useState<string[]>(() => readStoredTokens('whylowdps_matrix_temp_enchants'));
  useEffect(() => {
    const rehydrate = () => {
      try {
        const nextEnabled = localStorage.getItem('whylowdps_multi_consumables_enabled') === 'true';
        setMultiConsumableMode((prev) => (prev === nextEnabled ? prev : nextEnabled));
      } catch {}
      const nextFlasks = readStoredTokens('whylowdps_matrix_flasks');
      const nextFoods = readStoredTokens('whylowdps_matrix_foods');
      const nextPotions = readStoredTokens('whylowdps_matrix_potions');
      const nextAugments = readStoredTokens('whylowdps_matrix_augments');
      const nextTempEnchants = readStoredTokens('whylowdps_matrix_temp_enchants');
      setMatrixFlasks((prev) => (arraysEqual(prev, nextFlasks) ? prev : nextFlasks));
      setMatrixFoods((prev) => (arraysEqual(prev, nextFoods) ? prev : nextFoods));
      setMatrixPotions((prev) => (arraysEqual(prev, nextPotions) ? prev : nextPotions));
      setMatrixAugments((prev) => (arraysEqual(prev, nextAugments) ? prev : nextAugments));
      setMatrixTempEnchants((prev) =>
        arraysEqual(prev, nextTempEnchants) ? prev : nextTempEnchants
      );
    };
    window.addEventListener('whylowdps-consumables-matrix-changed', rehydrate);
    return () => window.removeEventListener('whylowdps-consumables-matrix-changed', rehydrate);
  }, []);
  useEffect(() => {
    if (!multiSelectAllowed && multiConsumableMode) {
      setMultiConsumableMode(false);
    }
  }, [multiSelectAllowed, multiConsumableMode]);

  useEffect(() => {
    try {
      localStorage.setItem('whylowdps_multi_consumables_enabled', String(multiConsumableMode));
      localStorage.setItem('whylowdps_matrix_flasks', JSON.stringify(matrixFlasks));
      localStorage.setItem('whylowdps_matrix_foods', JSON.stringify(matrixFoods));
      localStorage.setItem('whylowdps_matrix_potions', JSON.stringify(matrixPotions));
      localStorage.setItem('whylowdps_matrix_augments', JSON.stringify(matrixAugments));
      localStorage.setItem('whylowdps_matrix_temp_enchants', JSON.stringify(matrixTempEnchants));
    } catch {}
  }, [
    multiConsumableMode,
    matrixFlasks,
    matrixFoods,
    matrixPotions,
    matrixAugments,
    matrixTempEnchants,
  ]);

  useEffect(() => {
    // Until the server's lists are here, a choice missing from them may still be valid.
    if (optionsStatus !== 'ready') return;
    const allowed = (options: { token?: string; key: string }[]) =>
      new Set(options.map((opt) => opt.token || opt.key).filter(Boolean));
    const prune = (values: string[], options: { token?: string; key: string }[]) => {
      if (!options.length) return values;
      const allowedTokens = allowed(options);
      return values.filter((value) => allowedTokens.has(value));
    };
    const clearStaleSingle = (
      value: string,
      options: { token?: string; key: string }[],
      setValue: (next: string) => void
    ) => {
      if (!value || !options.length) return;
      if (!allowed(options).has(value)) setValue('');
    };

    setMatrixFlasks((prev) => {
      const next = prune(prev, flasks);
      return arraysEqual(prev, next) ? prev : next;
    });
    setMatrixFoods((prev) => {
      const next = prune(prev, foods);
      return arraysEqual(prev, next) ? prev : next;
    });
    setMatrixPotions((prev) => {
      const next = prune(prev, potions);
      return arraysEqual(prev, next) ? prev : next;
    });
    setMatrixAugments((prev) => {
      const next = prune(prev, augments);
      return arraysEqual(prev, next) ? prev : next;
    });
    setMatrixTempEnchants((prev) => {
      const next = prune(prev, tempEnchants);
      return arraysEqual(prev, next) ? prev : next;
    });

    if (!lockSingleConsumableOptions) {
      clearStaleSingle(consumableFlask, flasks, setConsumableFlask);
      clearStaleSingle(consumableFood, foods, setConsumableFood);
      clearStaleSingle(consumablePotion, potions, setConsumablePotion);
      clearStaleSingle(consumableAugmentation, augments, setConsumableAugmentation);
      clearStaleSingle(
        consumableTemporaryEnchant,
        tempEnchants,
        setConsumableTemporaryEnchant
      );
    }
  }, [
    optionsStatus,
    flasks,
    foods,
    potions,
    augments,
    tempEnchants,
    consumableFlask,
    consumableFood,
    consumablePotion,
    consumableAugmentation,
    consumableTemporaryEnchant,
    lockSingleConsumableOptions,
    setConsumableFlask,
    setConsumableFood,
    setConsumablePotion,
    setConsumableAugmentation,
    setConsumableTemporaryEnchant,
  ]);

  const setBuffManual = (key: string, value: boolean) => {
    const binding = raidBuffBindings[key];
    if (!binding) return;
    binding.setChecked(value);
    setBuffSource((prev) => ({ ...prev, [key]: 'manual' }));
  };

  useEffect(() => {
    const combined = `${simcInput || ''}\n${simcFooter || ''}\n${customApl || ''}`;
    if (!combined.trim()) return;
    const overrideMap: Record<string, boolean> = {};
    const re = /^\s*override\.([a-z0-9_]+)\s*=\s*([01])\s*$/gim;
    let match: RegExpExecArray | null;
    while ((match = re.exec(combined)) !== null) {
      overrideMap[match[1].toLowerCase()] = match[2] === '1';
    }
    for (const [key, value] of Object.entries(overrideMap)) {
      const binding = raidBuffBindings[key];
      if (binding) {
        binding.setChecked(value);
        setBuffSource((prev) => ({ ...prev, [key]: 'override' }));
      }
    }
    // Any previously overridden buff that no longer has override in SimC falls back to manual source.
    setBuffSource((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (next[key] === 'override' && !(key in overrideMap)) next[key] = 'manual';
      }
      return next;
    });
  }, [simcInput, simcFooter, customApl, raidBuffBindings]);

  useWowheadTooltips([
    externalBuffChaosBrand,
    externalBuffMysticTouch,
    externalBuffSkyfury,
    externalBuffPowerInfusion,
    raidBuffBloodlust,
    raidBuffArcaneIntellect,
    raidBuffPowerWordFortitude,
    raidBuffMarkOfTheWild,
    raidBuffBattleShout,
    raidBuffHuntersMark,
    raidBuffBleeding,
    consumableFlask,
    consumablePotion,
    consumableAugmentation,
    consumableTemporaryEnchant,
    consumableFood,
  ]);

  if (lockSingleConsumableOptions) {
    return null;
  }

  const selectedConsumableCount = multiConsumableMode
    ? matrixFlasks.length +
      matrixPotions.length +
      matrixAugments.length +
      matrixTempEnchants.length +
      matrixFoods.length
    : [
        consumableFlask,
        consumablePotion,
        consumableAugmentation,
        consumableTemporaryEnchant,
        consumableFood,
      ].filter(Boolean).length;
  const enabledRaidBuffCount = Object.values(raidBuffBindings).filter((binding) => binding.checked).length;
  const summary = summarizeConsumables(selectedConsumableCount, enabledRaidBuffCount);

  return (
    <SetupSection
      title="Consumables and buffs"
      summary={summary}
      dataTour="consumables-raid-buffs"
      actions={
          <button
            type="button"
            onClick={() => {
              const defaults = getAllAppDefaultOptions({
                characterKey: getCharacterDefaultsKeyFromSimcInput(simcInput),
              });
              setConsumableFlask(defaults['consumable.flask']);
              setConsumableFood(defaults['consumable.food']);
              setConsumablePotion(defaults['consumable.potion']);
              setConsumableAugmentation(defaults['consumable.augmentation']);
              setConsumableTemporaryEnchant(defaults['consumable.temporaryEnchant']);
              setRaidBuffBloodlust(defaults['raid.bloodlust']);
              setRaidBuffArcaneIntellect(defaults['raid.arcaneIntellect']);
              setRaidBuffPowerWordFortitude(defaults['raid.powerWordFortitude']);
              setRaidBuffMarkOfTheWild(defaults['raid.markOfTheWild']);
              setRaidBuffBattleShout(defaults['raid.battleShout']);
              setRaidBuffHuntersMark(defaults['raid.huntersMark']);
              setRaidBuffBleeding(defaults['raid.bleeding']);
              setExternalBuffMysticTouch(defaults['raid.mysticTouch']);
              setExternalBuffChaosBrand(defaults['raid.chaosBrand']);
              setExternalBuffSkyfury(defaults['raid.skyfury']);
              setExternalBuffPowerInfusion(defaults['raid.powerInfusion']);
              setBuffSource({
                bloodlust: 'default',
                arcane_intellect: 'default',
                power_word_fortitude: 'default',
                mark_of_the_wild: 'default',
                battle_shout: 'default',
                hunters_mark: 'default',
                bleeding: 'default',
                mystic_touch: 'default',
                chaos_brand: 'default',
                skyfury: 'default',
                power_infusion: 'default',
              });
            }}
            className="btn-sm"
          >
            Apply defaults
          </button>
      }
    >
      <ConsumablesAndBuffsControls
        mode={multiConsumableMode ? 'multi' : 'single'}
        options={{ flask: flasks, potion: potions, augmentation: augments, temporaryEnchant: tempEnchants, food: foods }}
        fields={{
          flask: { value: consumableFlask, onChange: setConsumableFlask, multiValues: matrixFlasks, onMultiChange: setMatrixFlasks },
          potion: { value: consumablePotion, onChange: setConsumablePotion, multiValues: matrixPotions, onMultiChange: setMatrixPotions },
          augmentation: { value: consumableAugmentation, onChange: setConsumableAugmentation, multiValues: matrixAugments, onMultiChange: setMatrixAugments },
          temporaryEnchant: { value: consumableTemporaryEnchant, onChange: setConsumableTemporaryEnchant, multiValues: matrixTempEnchants, onMultiChange: setMatrixTempEnchants },
          food: { value: consumableFood, onChange: setConsumableFood, multiValues: matrixFoods, onMultiChange: setMatrixFoods },
        }}
        beforeConsumables={
          multiSelectAllowed && (
            <ToggleOptionCard
              checked={multiConsumableMode}
              onToggle={() => setMultiConsumableMode((v) => !v)}
              title="Multi-select"
              description="Enable selecting several options and tiers per category."
            />
          )
        }
        buffState={(key) => {
          const fromExport = buffSource[key] === 'override';
          return {
            checked: raidBuffBindings[key]?.checked ?? false,
            disabled: fromExport,
            sourceLabel: fromExport ? 'From your export' : undefined,
            sourceDescription: 'Your SimC export sets this buff, so change it there.',
          };
        }}
        onBuffChange={setBuffManual}
        onAllBuffsChange={(checked) =>
          Object.keys(raidBuffBindings).forEach((key) => setBuffManual(key, checked))
        }
      />
    </SetupSection>
  );
}

export function AdvancedOptions() {
  const [activeTab, setActiveTab] = useState<ExpertTabKey>('footer');
  const {
    customApl,
    setCustomApl,
    includeTimeline,
    setIncludeTimeline,
    simcHeader,
    setSimcHeader,
    simcBasePlayer,
    setSimcBasePlayer,
    simcRaidActors,
    setSimcRaidActors,
    simcPostCombos,
    setSimcPostCombos,
    simcFooter,
    setSimcFooter,
  } = useSimContext();

  const expertValues: Record<ExpertTabKey, string> = useMemo(
    () => ({
      header: simcHeader,
      base_player: simcBasePlayer,
      raid_actors: simcRaidActors,
      post_combos: simcPostCombos,
      footer: simcFooter,
    }),
    [simcHeader, simcBasePlayer, simcRaidActors, simcPostCombos, simcFooter]
  );

  const expertSetters: Record<ExpertTabKey, (v: string) => void> = useMemo(
    () => ({
      header: setSimcHeader,
      base_player: setSimcBasePlayer,
      raid_actors: setSimcRaidActors,
      post_combos: setSimcPostCombos,
      footer: setSimcFooter,
    }),
    [setSimcHeader, setSimcBasePlayer, setSimcRaidActors, setSimcPostCombos, setSimcFooter]
  );

  const hasExpertContent = Object.values(expertValues).some((v) => v.trim());
  const isDefault = includeTimeline && !customApl && !hasExpertContent;
  const activeTabInfo = EXPERT_TABS.find((t) => t.key === activeTab)!;

  return (
    <SetupSection
      title="Advanced options"
      summary={isDefault ? 'Default' : 'Modified'}
      dataTour="advanced-options"
    >
        <div className="space-y-5">
          {/* Custom APL */}
          <div className="space-y-2">
            <label className="label-text">Custom APL / SimC Options</label>
            <textarea
              value={customApl}
              onChange={(e) => setCustomApl(e.target.value)}
              placeholder="Custom APL or expansion options (e.g., actions=..., midnight.*, use_blizzard_action_list=1)..."
              className="input-field h-28 resize-y font-mono text-sm leading-relaxed"
            />
            <p className="text-sm text-zinc-300">
              Override action priority lists or set expansion-specific options. Injected after the
              base actor.
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-surface-2/70 px-3.5 py-2.5">
            <div>
              <p className="text-base font-medium text-zinc-100">Timeline &amp; APL Analyzer</p>
              <p className="text-sm text-zinc-300">
                Include action sequence, cooldown timing, and buff uptime data in sim results.
              </p>
            </div>
            <Switch
              checked={includeTimeline}
              onClick={() => setIncludeTimeline(!includeTimeline)}
              aria-label="Timeline and APL Analyzer"
            />
          </div>

          {/* Expert Mode */}
          <ExpertToggle
            hasContent={hasExpertContent}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            expertValues={expertValues}
            expertSetters={expertSetters}
            activeTabInfo={activeTabInfo}
          />
        </div>
    </SetupSection>
  );
}

function ExpertToggle({
  hasContent,
  activeTab,
  setActiveTab,
  expertValues,
  expertSetters,
  activeTabInfo,
}: {
  hasContent: boolean;
  activeTab: ExpertTabKey;
  setActiveTab: (v: ExpertTabKey) => void;
  expertValues: Record<ExpertTabKey, string>;
  expertSetters: Record<ExpertTabKey, (v: string) => void>;
  activeTabInfo: (typeof EXPERT_TABS)[number];
}) {
  const [open, setOpen] = useState(hasContent);

  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2.5"
      >
        <SwitchTrack checked={open} />
        <span className="text-base font-medium text-zinc-100">Expert mode</span>
        {!open && hasContent && (
          <span className="rounded-md bg-gold/10 px-1.5 py-0.5 text-xs font-medium text-gold">
            Modified
          </span>
        )}
      </button>
      {open && (
        <div className="space-y-3">
          <div className="flex gap-1 overflow-x-auto">
            {EXPERT_TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                  activeTab === tab.key
                    ? 'border-gold/40 bg-gold/[0.08] text-gold'
                    : expertValues[tab.key].trim()
                      ? 'border-gold/30 bg-gold/[0.06] text-gold hover:border-gold/50'
                      : 'border-border bg-surface-2 text-zinc-200 hover:border-zinc-500 hover:text-white'
                }`}
              >
                {tab.label}
                {expertValues[tab.key].trim() && activeTab !== tab.key && (
                  <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-gold" />
                )}
              </button>
            ))}
          </div>
          <textarea
            value={expertValues[activeTab]}
            onChange={(e) => expertSetters[activeTab](e.target.value)}
            placeholder={`Paste ${activeTabInfo.label.toLowerCase()} SimC lines here…`}
            className="input-field h-32 resize-y font-mono text-sm leading-relaxed"
          />
          <p className="text-sm text-zinc-200">{activeTabInfo.desc}</p>
        </div>
      )}
    </div>
  );
}

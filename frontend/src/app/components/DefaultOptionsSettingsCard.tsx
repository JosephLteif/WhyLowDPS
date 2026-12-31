'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSimContext } from './SimContext';
import { useConsumableOptions } from '../lib/useConsumableOptions';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import { API_URL, fetchJson } from '../lib/api';
import { useAuth } from './AuthContext';
import ConsumablesAndBuffsControls, {
  type ConsumableKey,
} from './shared/ConsumablesAndBuffsControls';
import FightControls from './shared/FightControls';
import ToggleOptionCard from './shared/ToggleOptionCard';
import UpgradeSimulationModeSelector, {
  type UpgradeSimulationMode,
} from '../drop-finder/UpgradeSimulationModeSelector';
import {
  buildCharacterDefaultsKey,
  clearCharacterDefaultOption,
  getAllAppDefaultOptions,
  getCharacterDefaultsKeyFromSimcInput,
  getLastActiveCharacterDefaultsKey,
  isCharacterDefaultOverridden,
  resetCharacterAppDefaultOptions,
  resetGlobalAppDefaultOptions,
  resetAllAppDefaultOptions,
  reconcileConsumableDefaults,
  setAppDefaultOption,
  setLastActiveCharacterDefaultsKey,
  type AppDefaultKey,
  type AppDefaultValues,
} from '../lib/default-options';

/** Raid buff keys from the options catalog, and the default each one is saved under. */
const RAID_BUFF_DEFAULT_KEYS: Record<string, Extract<AppDefaultKey, `raid.${string}`>> = {
  bloodlust: 'raid.bloodlust',
  arcane_intellect: 'raid.arcaneIntellect',
  power_word_fortitude: 'raid.powerWordFortitude',
  mark_of_the_wild: 'raid.markOfTheWild',
  battle_shout: 'raid.battleShout',
  mystic_touch: 'raid.mysticTouch',
  chaos_brand: 'raid.chaosBrand',
  skyfury: 'raid.skyfury',
  hunters_mark: 'raid.huntersMark',
  bleeding: 'raid.bleeding',
  power_infusion: 'raid.powerInfusion',
};

interface BnetCharacter {
  name: string;
  realm: string;
  region: string;
  class?: string;
  spec?: string;
}

export default function DefaultOptionsSettingsCard() {
  const { simcInput } = useSimContext();
  const { lightMode } = useAuth();
  const { flasks, foods, potions, augments, tempEnchants, status: optionsStatus } =
    useConsumableOptions();
  const activeCharacterKey = getCharacterDefaultsKeyFromSimcInput(simcInput);
  const rememberedCharacterKey = getLastActiveCharacterDefaultsKey();
  const [selectedCharacterKey, setSelectedCharacterKey] = useState<string | null>(
    activeCharacterKey || rememberedCharacterKey
  );
  const [roster, setRoster] = useState<BnetCharacter[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const characterKey = selectedCharacterKey;
  const [scope, setScope] = useState<'global' | 'character'>('global');
  const [defaults, setDefaults] = useState<AppDefaultValues>(() => getAllAppDefaultOptions());
  const [savedNotice, setSavedNotice] = useState(false);
  const canUseCharacterScope = !!characterKey;

  useEffect(() => {
    if (activeCharacterKey && !selectedCharacterKey) {
      setSelectedCharacterKey(activeCharacterKey);
      setLastActiveCharacterDefaultsKey(activeCharacterKey);
    }
  }, [activeCharacterKey, selectedCharacterKey]);

  useEffect(() => {
    if (lightMode) {
      setRoster([]);
      setRosterLoading(false);
      return;
    }
    let cancelled = false;
    setRosterLoading(true);
    fetchJson<{ characters?: BnetCharacter[] }>(`${API_URL}/api/bnet/user/characters`)
      .then((data) => {
        if (cancelled) return;
        const chars = Array.isArray(data?.characters) ? data.characters : [];
        setRoster(chars);
        if (!selectedCharacterKey && chars.length > 0) {
          const first = chars[0];
          const firstKey = buildCharacterDefaultsKey(first.region, first.realm, first.name);
          if (firstKey) {
            setSelectedCharacterKey(firstKey);
            setLastActiveCharacterDefaultsKey(firstKey);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setRoster([]);
      })
      .finally(() => {
        if (!cancelled) setRosterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lightMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshDefaults = useCallback(() => {
    setDefaults(
      getAllAppDefaultOptions({
        characterKey: scope === 'character' ? characterKey : null,
      })
    );
  }, [scope, characterKey]);

  useEffect(() => {
    if (scope === 'character' && !canUseCharacterScope) {
      setScope('global');
      return;
    }
    refreshDefaults();
  }, [scope, canUseCharacterScope, refreshDefaults]);

  const updateDefault = useCallback(<K extends AppDefaultKey>(key: K, value: AppDefaultValues[K]) => {
    if (scope === 'character' && !characterKey) return;
    setAppDefaultOption(key, value, {
      scope,
      characterKey,
    });
    refreshDefaults();
    setSavedNotice(true);
  }, [scope, characterKey, refreshDefaults]);

  const clearCharacterOverride = useCallback(
    (key: AppDefaultKey) => {
      if (!characterKey) return;
      clearCharacterDefaultOption(key, characterKey);
      refreshDefaults();
      setSavedNotice(true);
    },
    [characterKey, refreshDefaults]
  );

  const resetDefaults = useCallback(() => {
    if (scope === 'character') {
      if (!characterKey) return;
      resetCharacterAppDefaultOptions(characterKey);
    } else {
      resetGlobalAppDefaultOptions();
    }
    refreshDefaults();
    setSavedNotice(true);
  }, [scope, characterKey, refreshDefaults]);

  const resetEverything = useCallback(() => {
    resetAllAppDefaultOptions();
    refreshDefaults();
    setSavedNotice(true);
  }, [refreshDefaults]);

  useEffect(() => {
    if (!savedNotice) return;
    const id = window.setTimeout(() => setSavedNotice(false), 1800);
    return () => window.clearTimeout(id);
  }, [savedNotice]);

  const isInherited = useCallback(
    (key: AppDefaultKey) => {
      if (scope !== 'character' || !characterKey) return false;
      return !isCharacterDefaultOverridden(key, characterKey);
    },
    [scope, characterKey]
  );

  const optionTitle = useCallback(
    (key: AppDefaultKey, baseTitle: string) =>
      isInherited(key) ? `${baseTitle} (Inheriting Global)` : baseTitle,
    [isInherited]
  );
  const topGearGlobalAffixesEnabled = Boolean(defaults['topgear.globalAffixes']);

  useEffect(() => {
    // Until the server's lists are here, a default missing from them may still be valid.
    if (optionsStatus !== 'ready') return;
    const removed = reconcileConsumableDefaults(
      {
        flask: flasks.map((option) => option.token).filter((token): token is string => !!token),
        food: foods.map((option) => option.token).filter((token): token is string => !!token),
        potion: potions.map((option) => option.token).filter((token): token is string => !!token),
        augmentation: augments.map((option) => option.token).filter((token): token is string => !!token),
        temporaryEnchant: tempEnchants.map((option) => option.token).filter((token): token is string => !!token),
      },
      characterKey,
    );
    if (removed.length > 0) {
      refreshDefaults();
      setSavedNotice(true);
    }
  }, [optionsStatus, flasks, foods, potions, augments, tempEnchants, characterKey, refreshDefaults]);

  /** Says where a character's value comes from, and lets an override go back to the global one. */
  const inheritNote = (key: AppDefaultKey) => {
    if (scope !== 'character') return null;
    if (isInherited(key)) return <p className="text-2xs text-zinc-400">Using global default</p>;
    return (
      <button
        type="button"
        onClick={() => clearCharacterOverride(key)}
        className="text-2xs text-gold hover:text-gold/80 font-semibold"
      >
        Use Global
      </button>
    );
  };
  const consumableField = (key: `consumable.${ConsumableKey}`) => ({
    value: defaults[key],
    onChange: (value: string) => updateDefault(key, value),
    note: inheritNote(key),
  });
  useWowheadTooltips([defaults]);

  return (
    <section className="rounded-xl border border-border/50 bg-surface/30 p-6 backdrop-blur-sm">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Default Options</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Startup defaults for Top Gear, Drop Finder, Fight Setup, Consumables, and Raid Buffs.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScope('global')}
                className={`rounded-md border px-2.5 py-1 text-2xs font-semibold transition-colors ${
                  scope === 'global'
                    ? 'border-gold/45 bg-gold/[0.12] text-gold'
                    : 'border-zinc-600 bg-zinc-900/70 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800'
                }`}
              >
                Global Defaults
              </button>
              <button
                type="button"
                disabled={!canUseCharacterScope}
                onClick={() => setScope('character')}
                className={`rounded-md border px-2.5 py-1 text-2xs font-semibold transition-colors ${
                  scope === 'character'
                    ? 'border-gold/45 bg-gold/[0.12] text-gold'
                    : 'border-zinc-600 bg-zinc-900/70 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                Character Overrides
              </button>
            </div>
            {scope === 'character' && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-2xs text-zinc-400">Character:</span>
                <select
                  value={selectedCharacterKey || ''}
                  onChange={(e) => {
                    const next = e.target.value || null;
                    setSelectedCharacterKey(next);
                    if (next) setLastActiveCharacterDefaultsKey(next);
                  }}
                  className="field-sm"
                >
                  {!canUseCharacterScope && <option value="">Select character...</option>}
                  {roster.map((char) => {
                    const key = buildCharacterDefaultsKey(char.region, char.realm, char.name);
                    if (!key) return null;
                    const label = `${char.name} - ${char.realm} (${char.region?.toUpperCase() || 'NA'})`;
                    return (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    );
                  })}
                </select>
                {rosterLoading && <span className="text-2xs text-zinc-400">Loading roster...</span>}
              </div>
            )}
            {scope === 'character' && !canUseCharacterScope && (
              <p className="mt-2 text-2xs text-zinc-400">
                Character overrides become available after loading a character profile.
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {savedNotice && (
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-2xs font-semibold text-emerald-300">
                Defaults Saved
              </span>
            )}
            <button
              type="button"
              onClick={resetDefaults}
              className="rounded-md border border-zinc-600 bg-zinc-900/70 px-2.5 py-1 text-2xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:bg-zinc-800"
            >
              {scope === 'character' ? 'Clear Character Overrides' : 'Reset Global Defaults'}
            </button>
            <button
              type="button"
              onClick={resetEverything}
              className="rounded-md border border-red-700/40 bg-red-950/25 px-2.5 py-1 text-2xs font-semibold text-red-300 transition-colors hover:bg-red-900/30"
            >
              Reset All
            </button>
          </div>
        </div>

        <div className="card flex flex-col gap-4 p-5 sm:flex-row">
          <ToggleOptionCard
            checked={defaults['topgear.globalAffixes']}
            onToggle={() => updateDefault('topgear.globalAffixes', !defaults['topgear.globalAffixes'])}
            title={optionTitle('topgear.globalAffixes', 'Global Enchants & Gems')}
            description="Manage enchants and gems centrally with Enchant & Gem Rules by default"
            note={
              scope === 'character' ? (
                isInherited('topgear.globalAffixes') ? (
                  <span className="text-zinc-400">Inheriting from global defaults</span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearCharacterOverride('topgear.globalAffixes');
                    }}
                    className="text-2xs font-semibold text-gold hover:text-gold/80"
                  >
                    Use Global
                  </button>
                )
              ) : null
            }
          />
          <ToggleOptionCard
            checked={topGearGlobalAffixesEnabled ? false : defaults['topgear.copyEnchants']}
            onToggle={() => {
              if (topGearGlobalAffixesEnabled) return;
              updateDefault('topgear.copyEnchants', !defaults['topgear.copyEnchants']);
            }}
            disabled={topGearGlobalAffixesEnabled}
            title={optionTitle('topgear.copyEnchants', 'Copy Enchants/Gems')}
            description={
              topGearGlobalAffixesEnabled
                ? 'Disabled while Global Enchants & Gems is enabled because central rules override affixes'
                : "Apply equipped enchants and gems to items that don't have one"
            }
            note={
              scope === 'character' ? (
                isInherited('topgear.copyEnchants') ? (
                  <span className="text-zinc-400">Inheriting from global defaults</span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearCharacterOverride('topgear.copyEnchants');
                    }}
                    className="text-2xs font-semibold text-gold hover:text-gold/80"
                  >
                    Use Global
                  </button>
                )
              ) : null
            }
          />
          <ToggleOptionCard
            checked={defaults['topgear.maxUpgrade']}
            onToggle={() => updateDefault('topgear.maxUpgrade', !defaults['topgear.maxUpgrade'])}
            title={optionTitle('topgear.maxUpgrade', 'Sim Highest Upgrade')}
            description="Treat all selected gear as their maximum upgrade level"
            note={
              scope === 'character' ? (
                isInherited('topgear.maxUpgrade') ? (
                  <span className="text-zinc-400">Inheriting from global defaults</span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearCharacterOverride('topgear.maxUpgrade');
                    }}
                    className="text-2xs font-semibold text-gold hover:text-gold/80"
                  >
                    Use Global
                  </button>
                )
              ) : null
            }
          />
          <ToggleOptionCard
            checked={defaults['topgear.catalyst']}
            onToggle={() => updateDefault('topgear.catalyst', !defaults['topgear.catalyst'])}
            title={optionTitle('topgear.catalyst', 'Revival Catalyst')}
            description="Convert highest item per slot"
            note={
              scope === 'character' ? (
                isInherited('topgear.catalyst') ? (
                  <span className="text-zinc-400">Inheriting from global defaults</span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearCharacterOverride('topgear.catalyst');
                    }}
                    className="text-2xs font-semibold text-gold hover:text-gold/80"
                  >
                    Use Global
                  </button>
                )
              ) : null
            }
          />
        </div>

        <div className="card space-y-4 p-5">
          <div>
            <p className="text-base font-medium text-zinc-100">Drop Finder</p>
            <p className="text-[14px] text-zinc-300">Configure default behavior for Drop Finder options.</p>
          </div>

          <UpgradeSimulationModeSelector
            value={defaults['dropfinder.upgradeMode'] as UpgradeSimulationMode}
            onChange={(mode) => updateDefault('dropfinder.upgradeMode', mode)}
            legend={optionTitle('dropfinder.upgradeMode', 'Item level to sim')}
            action={
              scope === 'character' && !isInherited('dropfinder.upgradeMode') ? (
                <button
                  type="button"
                  onClick={() => clearCharacterOverride('dropfinder.upgradeMode')}
                  className="text-2xs font-semibold text-gold hover:text-gold/80"
                >
                  Use Global
                </button>
              ) : null
            }
          />

          <div className="grid gap-4 border-t border-border pt-4 lg:grid-cols-2">
            {(
              [
                [
                  'dropfinder.autoCatalyst',
                  'Auto Catalyst',
                  'Add catalyst-converted alternatives for eligible items.',
                ],
                [
                  'dropfinder.copyEnchants',
                  'Copy Enchants/Gems',
                  "Apply equipped enchants and gems to items that don't have one.",
                ],
              ] as const
            ).map(([key, title, desc]) => (
              <ToggleOptionCard
                key={key}
                checked={defaults[key]}
                onToggle={() => updateDefault(key, !defaults[key])}
                title={optionTitle(key, title)}
                description={desc}
                note={
                  scope === 'character' ? (
                    isInherited(key) ? (
                      <span className="text-zinc-400">Inheriting from global defaults</span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          clearCharacterOverride(key);
                        }}
                        className="text-2xs font-semibold text-gold hover:text-gold/80"
                      >
                        Use Global
                      </button>
                    )
                  ) : null
                }
              />
            ))}
          </div>
        </div>

        <div className="card space-y-4 p-5">
          <p className="text-base font-medium text-zinc-100">Fight</p>
          <FightControls
            fightStyle={defaults['fight.fightStyle']}
            onFightStyleChange={(value) => updateDefault('fight.fightStyle', value)}
            fightLength={defaults['fight.fightLength']}
            onFightLengthChange={(value) => updateDefault('fight.fightLength', value)}
            targetCount={defaults['fight.targetCount']}
            onTargetCountChange={(value) => updateDefault('fight.targetCount', value)}
            notes={{
              fightStyle: inheritNote('fight.fightStyle'),
              fightLength: inheritNote('fight.fightLength'),
              targetCount: inheritNote('fight.targetCount'),
            }}
          />
        </div>

        <div className="card p-5">
          <ConsumablesAndBuffsControls
            options={{
              flask: flasks,
              potion: potions,
              augmentation: augments,
              temporaryEnchant: tempEnchants,
              food: foods,
            }}
            fields={{
              flask: consumableField('consumable.flask'),
              potion: consumableField('consumable.potion'),
              augmentation: consumableField('consumable.augmentation'),
              temporaryEnchant: consumableField('consumable.temporaryEnchant'),
              food: consumableField('consumable.food'),
            }}
            buffState={(key) => ({
              checked: Boolean(defaults[RAID_BUFF_DEFAULT_KEYS[key]]),
              sourceLabel: isInherited(RAID_BUFF_DEFAULT_KEYS[key]) ? 'Global' : undefined,
              sourceDescription: 'This character uses your global default.',
            })}
            onBuffChange={(key, checked) => updateDefault(RAID_BUFF_DEFAULT_KEYS[key], checked)}
            onAllBuffsChange={(checked) =>
              Object.values(RAID_BUFF_DEFAULT_KEYS).forEach((key) => updateDefault(key, checked))
            }
          />
        </div>
      </div>
    </section>
  );
}

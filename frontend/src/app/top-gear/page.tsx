'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import ErrorAlert from '../components/ErrorAlert';
import SimulationLaunchButton from '../components/SimulationLaunchButton';
import { useSimContext } from '../components/SimContext';
import TopGearItemSelector from '../components/TopGearItemSelector';
import {
  pairedTopGearSlot,
  tickedAlternatives,
  uidMatchesItem,
  usableLeftOut,
} from '../components/top-gear/leftOutEquipped';
import {
  changeCopies,
  countedCopies,
  type LocalGearItem,
  isSingleWeapon,
} from '../components/top-gear/weaponCopies';
import ExpansionTraitSection from '../components/top-gear/ExpansionTraitSection';
import type { SavedVariantStudioState } from '../components/top-gear/TopGearVariantStudio';
import SimReturnNotice from '../components/shared/SimReturnNotice';
import ToggleOptionCard from '../components/shared/ToggleOptionCard';
import { API_URL } from '../lib/api';
import { getAppDefaultOption, getCharacterDefaultsKeyFromSimcInput } from '../lib/default-options';
import { usableTraitChoices, useExpansionTraits } from '../lib/expansion-traits';
import { buildGearItemIdentity } from '../lib/gear-utils';
import { useConsumableOptions } from '../lib/useConsumableOptions';
import { useSimSubmit } from '../lib/useSimSubmit';
import {
  consumeSimAgainState,
  consumeSimReturnNotice,
  type SimReturnNotice as SimReturnNoticeType,
} from '../lib/sim-return';
import type { ResolvedItem, ResolveGearResponse } from '../lib/types';
import { registerBottomBar } from '../components/shared/NotificationDock';

const TOP_GEAR_SIM_AGAIN_KEY = 'top-gear';

function appendLocalItemsToSimcInput(baseInput: string, localItems: LocalGearItem[]): string {
  let result = baseInput;
  if (localItems.length === 0) return result;

  const vaultItems = localItems.filter((li) => li.origin === 'vault');
  const bagItems = localItems.filter((li) => li.origin !== 'vault');

  if (vaultItems.length > 0) {
    const vaultLines = vaultItems.map((li) => `# ${li.slot}=${li.simc_string}`).join('\n');
    const endMarker = '### End of Weekly Reward Choices';
    if (result.includes(endMarker)) {
      result = result.replace(endMarker, vaultLines + '\n' + endMarker);
    } else {
      result = result + '\n' + vaultLines;
    }
  }
  if (bagItems.length > 0) {
    const bagLines = bagItems.map((li) => `# ${li.slot}=${li.simc_string}`).join('\n');
    result = result + '\n' + bagLines;
  }
  return result;
}
function arraysEqual(a: string[], b: string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function buildVariantRuleBaseKey(item: ResolvedItem): string {
  return buildGearItemIdentity({
    item_id: item.item_id,
    bonus_ids: item.bonus_ids,
    origin: 'variant-rules',
    ilevel: item.ilevel,
    enchant_id: 0,
    gem_id: 0,
    gem_ids: [],
    crafted_stats: item.crafted_stats,
    embellishment_item_id: item.embellishment_item_id,
    simc_string: item.simc_string,
  });
}

function stripEnchantForPayload(item: ResolvedItem): ResolvedItem {
  return {
    ...item,
    enchant_id: 0,
    enchant_name: '',
    prevent_copy_enchant: true,
    simc_string: item.simc_string.replace(/,enchant_id=[0-9]+/, ''),
  };
}

function stripAffixesForPayload(item: ResolvedItem): ResolvedItem {
  return {
    ...item,
    enchant_id: 0,
    enchant_name: '',
    gem_id: 0,
    gem_ids: [],
    gem_name: '',
    gem_icon: '',
    prevent_copy_enchant: true,
    prevent_copy_gem: true,
    simc_string: item.simc_string
      .replace(/,enchant_id=[0-9]+/, '')
      .replace(/,gem_id=[0-9/:]+/, ''),
  };
}
interface TopGearSimAgainState {
  simcInput?: string;
  selectedUids?: Record<string, string[]>;
  leftOutEquipped?: string[];
  localItems?: LocalGearItem[];
  savedVariantCopiesBySlot?: Record<string, ResolvedItem[]>;
  savedVariantRuleState?: SavedVariantStudioState | null;
  globalAffixesEnabled?: boolean;
  maxUpgrade?: boolean;
  copyEnchants?: boolean;
  catalyst?: boolean;
  catalystCharges?: number | null;
  compareConsumables?: boolean;
  matrixFlasks?: string[];
  matrixFoods?: string[];
  matrixPotions?: string[];
  matrixAugments?: string[];
  matrixTempEnchants?: string[];
  traitChoices?: number[];
}

export default function TopGearPage() {
  const { simcInput, setSimcInput, maxCombinations, talentBuilds } = useSimContext();
  const characterDefaultsKey = getCharacterDefaultsKeyFromSimcInput(simcInput);
  const [resolved, setResolved] = useState<ResolveGearResponse | null>(null);
  const [selectedUids, setSelectedUids] = useState<Record<string, Set<string>>>({});
  /** Slots whose equipped item is not ticked. */
  const [leftOutEquipped, setLeftOutEquipped] = useState<string[]>([]);
  const [localItems, setLocalItems] = useState<LocalGearItem[]>([]);
  const [savedVariantCopiesBySlot, setSavedVariantCopiesBySlot] = useState<
    Record<string, ResolvedItem[]>
  >({});
  const [savedVariantRuleState, setSavedVariantRuleState] = useState<SavedVariantStudioState | null>(null);
  const [globalAffixesEnabled, setGlobalAffixesEnabled] = useState(() =>
    getAppDefaultOption('topgear.globalAffixes', { characterKey: characterDefaultsKey })
  );
  const [maxUpgrade, setMaxUpgrade] = useState(() =>
    getAppDefaultOption('topgear.maxUpgrade', { characterKey: characterDefaultsKey })
  );
  const [copyEnchants, setCopyEnchants] = useState(() =>
    getAppDefaultOption('topgear.copyEnchants', { characterKey: characterDefaultsKey })
  );
  const [catalyst, setCatalyst] = useState(() =>
    getAppDefaultOption('topgear.catalyst', { characterKey: characterDefaultsKey })
  );
  const [catalystCharges, setCatalystCharges] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [comboCount, setComboCount] = useState(0);
  const [comboComputing, setComboComputing] = useState(false);
  const [comboCountComputed, setComboCountComputed] = useState(false);
  const [comboLimitReached, setComboLimitReached] = useState(false);
  const [comboError, setComboError] = useState('');
  const [returnNotice, setReturnNotice] = useState<SimReturnNoticeType | null>(null);
  const [compareConsumables, setCompareConsumables] = useState(false);
  const [matrixFlasks, setMatrixFlasks] = useState<string[]>([]);
  const [matrixFoods, setMatrixFoods] = useState<string[]>([]);
  const [matrixPotions, setMatrixPotions] = useState<string[]>([]);
  const [matrixAugments, setMatrixAugments] = useState<string[]>([]);
  const [matrixTempEnchants, setMatrixTempEnchants] = useState<string[]>([]);
  const [tickedTraits, setTickedTraits] = useState<number[]>([]);
  const expansionTraits = useExpansionTraits(simcInput);
  const traitChoices = useMemo(
    () => usableTraitChoices(expansionTraits, tickedTraits),
    [expansionTraits, tickedTraits]
  );
  const prevInputRef = useRef('');
  const prevUpgradeRef = useRef(false);
  const prevCatalystRef = useRef(false);
  const prevForceResolveSignalRef = useRef(0);
  const skipNextInputResetRef = useRef(false);
  const skipNextResolveRef = useRef(false);
  const previousSimcInputRef = useRef(simcInput);
  const localItemsRef = useRef<LocalGearItem[]>(localItems);
  const comboRequestSeqRef = useRef(0);
  const resolveRequestSeqRef = useRef(0);
  const [forceResolveSignal, setForceResolveSignal] = useState(0);
  const { flasks, foods, potions, augments, tempEnchants } = useConsumableOptions();
  const hasConsumableMatrix = compareConsumables
    && (matrixFlasks.length > 0
      || matrixFoods.length > 0
      || matrixPotions.length > 0
      || matrixAugments.length > 0
      || matrixTempEnchants.length > 0);
  const isMultiConsumablesEnabledNow = () => {
    try {
      return localStorage.getItem('whylowdps_multi_consumables_enabled') === 'true';
    } catch {
      return false;
    }
  };
  const readStoredMatrixTokens = (key: string): string[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
    } catch {
      return [];
    }
  };
  const filterMatrixTokens = (
    tokens: string[],
    options: { token?: string; key: string }[]
  ): string[] => {
    if (!options.length) return [];
    const allowed = new Set(options.map((opt) => opt.token || opt.key).filter(Boolean));
    return tokens.filter((token) => allowed.has(token));
  };

  const hydrateConsumableMatrixFromStorage = useCallback(() => {
    try {
      const enabled = localStorage.getItem('whylowdps_multi_consumables_enabled') === 'true';
      setCompareConsumables((prev) => (prev === enabled ? prev : enabled));
      const read = (key: string): string[] => {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) return [];
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
        } catch {
          return [];
        }
      };
      const nextFlasks = read('whylowdps_matrix_flasks');
      const nextFoods = read('whylowdps_matrix_foods');
      const nextPotions = read('whylowdps_matrix_potions');
      const nextAugments = read('whylowdps_matrix_augments');
      const nextTempEnchants = read('whylowdps_matrix_temp_enchants');
      setMatrixFlasks((prev) => (arraysEqual(prev, nextFlasks) ? prev : nextFlasks));
      setMatrixFoods((prev) => (arraysEqual(prev, nextFoods) ? prev : nextFoods));
      setMatrixPotions((prev) => (arraysEqual(prev, nextPotions) ? prev : nextPotions));
      setMatrixAugments((prev) => (arraysEqual(prev, nextAugments) ? prev : nextAugments));
      setMatrixTempEnchants((prev) =>
        arraysEqual(prev, nextTempEnchants) ? prev : nextTempEnchants
      );
    } catch {}
  }, []);

  useEffect(() => {
    localItemsRef.current = localItems;
  }, [localItems]);

  useEffect(() => {
    hydrateConsumableMatrixFromStorage();
    const onMatrixChanged = () => hydrateConsumableMatrixFromStorage();
    window.addEventListener('whylowdps-consumables-matrix-changed', onMatrixChanged);
    return () => window.removeEventListener('whylowdps-consumables-matrix-changed', onMatrixChanged);
  }, [hydrateConsumableMatrixFromStorage]);

  useEffect(() => {
    const restored = consumeSimAgainState<TopGearSimAgainState>(TOP_GEAR_SIM_AGAIN_KEY);
    const notice = consumeSimReturnNotice(TOP_GEAR_SIM_AGAIN_KEY);
    if (notice) setReturnNotice(notice);
    if (!restored) return;

    const restoredInput =
      typeof restored.simcInput === 'string' && restored.simcInput.trim().length > 0
        ? restored.simcInput.trim()
        : null;
    if (restoredInput) setSimcInput(restoredInput);

    if (restored.selectedUids && typeof restored.selectedUids === 'object') {
      const next: Record<string, Set<string>> = {};
      for (const [slot, values] of Object.entries(restored.selectedUids)) {
        next[slot] = new Set(Array.isArray(values) ? values.filter((v) => typeof v === 'string') : []);
      }
      setSelectedUids(next);
    }
    if (Array.isArray(restored.leftOutEquipped)) {
      setLeftOutEquipped(restored.leftOutEquipped.filter((slot) => typeof slot === 'string'));
    }

    if (Array.isArray(restored.localItems)) {
      setLocalItems(
        restored.localItems.filter(
          (item) =>
            !!item &&
            typeof item.slot === 'string' &&
            typeof item.simc_string === 'string' &&
            typeof item.origin === 'string'
        )
      );
    }
    if (restored.savedVariantCopiesBySlot && typeof restored.savedVariantCopiesBySlot === 'object') {
      const next: Record<string, ResolvedItem[]> = {};
      for (const [slot, values] of Object.entries(restored.savedVariantCopiesBySlot)) {
        next[slot] = Array.isArray(values)
          ? values.filter(
              (item): item is ResolvedItem =>
                !!item &&
                typeof item === 'object' &&
                typeof item.uid === 'string' &&
                typeof item.slot === 'string' &&
                typeof item.simc_string === 'string'
            )
          : [];
      }
      setSavedVariantCopiesBySlot(next);
    }
    if (restored.savedVariantRuleState && typeof restored.savedVariantRuleState === 'object') {
      setSavedVariantRuleState(restored.savedVariantRuleState);
    }
    if (typeof restored.globalAffixesEnabled === 'boolean') {
      setGlobalAffixesEnabled(restored.globalAffixesEnabled);
    }

    if (typeof restored.maxUpgrade === 'boolean') setMaxUpgrade(restored.maxUpgrade);
    if (typeof restored.copyEnchants === 'boolean') setCopyEnchants(restored.copyEnchants);
    if (typeof restored.catalyst === 'boolean') setCatalyst(restored.catalyst);
    if (restored.catalystCharges == null || Number.isFinite(restored.catalystCharges)) {
      setCatalystCharges(restored.catalystCharges ?? null);
    }
    if (typeof restored.compareConsumables === 'boolean') setCompareConsumables(restored.compareConsumables);
    const restoredFlasks = Array.isArray(restored.matrixFlasks)
      ? restored.matrixFlasks.filter((x) => typeof x === 'string')
      : null;
    const restoredFoods = Array.isArray(restored.matrixFoods)
      ? restored.matrixFoods.filter((x) => typeof x === 'string')
      : null;
    const restoredPotions = Array.isArray(restored.matrixPotions)
      ? restored.matrixPotions.filter((x) => typeof x === 'string')
      : null;
    const restoredAugments = Array.isArray(restored.matrixAugments)
      ? restored.matrixAugments.filter((x) => typeof x === 'string')
      : null;
    const restoredTempEnchants = Array.isArray(restored.matrixTempEnchants)
      ? restored.matrixTempEnchants.filter((x) => typeof x === 'string')
      : null;

    if (Array.isArray(restored.traitChoices)) {
      setTickedTraits(restored.traitChoices.filter((id) => typeof id === 'number'));
    }

    if (restoredFlasks) setMatrixFlasks(restoredFlasks);
    if (restoredFoods) setMatrixFoods(restoredFoods);
    if (restoredPotions) setMatrixPotions(restoredPotions);
    if (restoredAugments) setMatrixAugments(restoredAugments);
    if (restoredTempEnchants) setMatrixTempEnchants(restoredTempEnchants);

    // Keep shared consumable UI in sync on Sim Again restore.
    try {
      if (typeof restored.compareConsumables === 'boolean') {
        localStorage.setItem(
          'whylowdps_multi_consumables_enabled',
          String(restored.compareConsumables)
        );
      }
      if (restoredFlasks) localStorage.setItem('whylowdps_matrix_flasks', JSON.stringify(restoredFlasks));
      if (restoredFoods) localStorage.setItem('whylowdps_matrix_foods', JSON.stringify(restoredFoods));
      if (restoredPotions) localStorage.setItem('whylowdps_matrix_potions', JSON.stringify(restoredPotions));
      if (restoredAugments) localStorage.setItem('whylowdps_matrix_augments', JSON.stringify(restoredAugments));
      if (restoredTempEnchants) localStorage.setItem(
        'whylowdps_matrix_temp_enchants',
        JSON.stringify(restoredTempEnchants)
      );
      window.dispatchEvent(new CustomEvent('whylowdps-consumables-matrix-changed'));
    } catch {}

    prevInputRef.current = restoredInput ?? simcInput.trim();
    prevUpgradeRef.current =
      typeof restored.maxUpgrade === 'boolean' ? restored.maxUpgrade : maxUpgrade;
    prevCatalystRef.current =
      typeof restored.catalyst === 'boolean' ? restored.catalyst : catalyst;

    skipNextInputResetRef.current = true;
    setForceResolveSignal((v) => v + 1);
  }, [simcInput, maxUpgrade, catalyst, setSimcInput]);

  useEffect(() => {
    if (simcInput === previousSimcInputRef.current) return;
    previousSimcInputRef.current = simcInput;
    setCopyEnchants(
      getAppDefaultOption('topgear.copyEnchants', { characterKey: characterDefaultsKey })
    );
    setGlobalAffixesEnabled(
      getAppDefaultOption('topgear.globalAffixes', { characterKey: characterDefaultsKey })
    );
    setMaxUpgrade(
      getAppDefaultOption('topgear.maxUpgrade', { characterKey: characterDefaultsKey })
    );
    setCatalyst(
      getAppDefaultOption('topgear.catalyst', { characterKey: characterDefaultsKey })
    );
  }, [simcInput, characterDefaultsKey]);

  // Resolve gear when simc input, maxUpgrade, or catalyst changes
  useEffect(() => {
    const trimmed = simcInput.trim();
    const inputChanged = trimmed !== prevInputRef.current;
    const upgradeChanged = maxUpgrade !== prevUpgradeRef.current;
    const catalystChanged = catalyst !== prevCatalystRef.current;
    const forceResolve = forceResolveSignal !== prevForceResolveSignalRef.current;
    prevForceResolveSignalRef.current = forceResolveSignal;

    if (skipNextResolveRef.current) {
      skipNextResolveRef.current = false;
      return;
    }

    if (!forceResolve && !inputChanged && !upgradeChanged && !catalystChanged) return;

    if (trimmed.length < 10) {
      setResolved(null);
      setSelectedUids({});
      prevInputRef.current = trimmed;
      prevUpgradeRef.current = maxUpgrade;
      prevCatalystRef.current = catalyst;
      return;
    }

    const timer = setTimeout(
      async () => {
        const requestSeq = ++resolveRequestSeqRef.current;
        const controller = new AbortController();
        prevInputRef.current = trimmed;
        prevUpgradeRef.current = maxUpgrade;
        prevCatalystRef.current = catalyst;
        setResolving(true);
        try {
          const res = await fetch(`${API_URL}/api/gear/resolve`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              simc_input: appendLocalItemsToSimcInput(simcInput, localItemsRef.current),
              max_upgrade: maxUpgrade,
              catalyst,
            }),
            signal: controller.signal,
          });
          if (requestSeq !== resolveRequestSeqRef.current) return;
          if (!res.ok) {
            setResolved(null);
            setSelectedUids({});
            return;
          }
          const data: ResolveGearResponse = await res.json();
          if (requestSeq !== resolveRequestSeqRef.current) return;

          const hasAlternatives = Object.values(data.slots).some(
            (slot) => slot.alternatives.length > 0
          );
          if (!hasAlternatives) {
            setResolved(null);
            setSelectedUids({});
            setLocalItems([]);
            setSavedVariantCopiesBySlot({});
            setSavedVariantRuleState(null);
            return;
          }

          setResolved(data);

          if (inputChanged && data.catalyst_charges != null) {
            setCatalystCharges(data.catalyst_charges);
          }

          if (inputChanged) {
            if (skipNextInputResetRef.current) {
              skipNextInputResetRef.current = false;
              return;
            }
            setSelectedUids({});
            setLeftOutEquipped([]);
            setTickedTraits([]);
            setLocalItems([]);
            setSavedVariantCopiesBySlot({});
            setSavedVariantRuleState(null);
          }
        } catch {
          if (requestSeq !== resolveRequestSeqRef.current) return;
          setResolved(null);
          setSelectedUids({});
          setSavedVariantCopiesBySlot({});
          setSavedVariantRuleState(null);
        } finally {
          if (requestSeq !== resolveRequestSeqRef.current) return;
          setResolving(false);
        }
      },
      inputChanged ? 300 : 0
    );
    return () => {
      clearTimeout(timer);
      // Invalidate any in-flight resolve for previous dependencies.
      resolveRequestSeqRef.current += 1;
    };
  }, [simcInput, maxUpgrade, catalyst, forceResolveSignal]);

  const buildSubmitInput = useCallback((): string => {
    return appendLocalItemsToSimcInput(simcInput, localItems);
  }, [simcInput, localItems]);

  const buildSelectedUidsJson = useCallback((): Record<string, string[]> => {
    if (!resolved) return {};
    const result: Record<string, string[]> = {};
    const slots = new Set([
      ...Object.keys(selectedUids),
      ...Object.keys(savedVariantCopiesBySlot),
    ]);
    for (const slot of slots) {
      const uids = selectedUids[slot] || new Set<string>();
      const slotRes = resolved.slots[slot];
      const slotItems: ResolvedItem[] = slotRes
        ? [slotRes.equipped, ...slotRes.alternatives].filter(
            (item): item is ResolvedItem => Boolean(item)
          )
        : [];
      const virtualItems = savedVariantCopiesBySlot[slot] || [];
      const replacedBaseKeys = new Set(virtualItems.map(buildVariantRuleBaseKey));
      const allSlotItems = [...slotItems, ...virtualItems];
      const included = new Set<string>();
      for (const uid of uids) {
        const matches = allSlotItems.filter((candidate) => uidMatchesItem(uid, candidate));
        if (matches.length === 0) {
          included.add(uid);
          continue;
        }
        for (const item of matches) {
          if (
            globalAffixesEnabled &&
            replacedBaseKeys.size > 0 &&
            !virtualItems.some((virtualItem) => virtualItem.uid === item.uid) &&
            replacedBaseKeys.has(buildVariantRuleBaseKey(item))
          ) {
            continue;
          }
          included.add(item.uid);
        }
      }
      if (globalAffixesEnabled) {
        for (const item of virtualItems) {
          included.add(item.uid);
        }
      }
      if (included.size > 0) {
        result[slot] = [...included];
      }
    }
    for (const slot of ['finger1', 'finger2', 'trinket1', 'trinket2']) {
      const paired = pairedTopGearSlot(slot);
      if (!paired) continue;
      const union = new Set<string>([...(result[slot] || []), ...(result[paired] || [])]);
      if (union.size > 0) {
        if (globalAffixesEnabled) {
          const slotEquipped = resolved.slots[slot]?.equipped;
          const pairedEquipped = resolved.slots[paired]?.equipped;
          if (slotEquipped) union.add(slotEquipped.uid);
          if (pairedEquipped) union.add(pairedEquipped.uid);
        }
        const values = [...union];
        result[slot] = values;
        result[paired] = values;
      }
    }
    return result;
  }, [globalAffixesEnabled, resolved, savedVariantCopiesBySlot, selectedUids]);

  const buildItemsBySlotJson = useCallback((): Record<string, any[]> | null => {
    if (!resolved) return null;
    const leftOutWornKeys = new Set<string>();
    const leftOutRuleKeys = new Set<string>();
    const isSingle = (item: ResolvedItem) => isSingleWeapon(localItems, item, maxUpgrade);
    for (const slot of usableLeftOut(resolved, selectedUids, leftOutEquipped, isSingle)) {
      const equipped = resolved.slots[slot].equipped!;
      const ruleKey = buildVariantRuleBaseKey(equipped);
      leftOutWornKeys.add(ruleKey);
      if (!globalAffixesEnabled) continue;
      // The enchant and gem rules make copies of the equipped item, which have to go too.
      const paired = pairedTopGearSlot(slot);
      const ticked = tickedAlternatives(resolved, selectedUids, paired ? [slot, paired] : [slot]);
      if (!ticked.some((item) => buildVariantRuleBaseKey(item) === ruleKey)) {
        leftOutRuleKeys.add(ruleKey);
      }
    }
    const markLeftOut = (item: ResolvedItem) => {
      const keys = item.origin === 'equipped' ? leftOutWornKeys : leftOutRuleKeys;
      return keys.has(buildVariantRuleBaseKey(item)) ? { ...item, leave_out: true } : item;
    };
    const markSingle = (item: ResolvedItem) =>
      isSingle(item) ? { ...item, single_copy: true } : item;
    const result: Record<string, any[]> = {};
    for (const [slot, slotRes] of Object.entries(resolved.slots)) {
      const paired = pairedTopGearSlot(slot);
      const pairedSlotRes = paired ? resolved.slots[paired] : null;
      const selectedForSlot = new Set<string>([
        ...(selectedUids[slot] || []),
        ...(paired ? selectedUids[paired] || [] : []),
      ]);
      const virtualItems = savedVariantCopiesBySlot[slot] || [];
      const pairedVirtualItems = paired ? savedVariantCopiesBySlot[paired] || [] : [];
      const groupedVirtualItems = [...virtualItems, ...pairedVirtualItems];
      const replacedBaseKeys = new Set(groupedVirtualItems.map(buildVariantRuleBaseKey));
      const hasForceClearEnchantRule = groupedVirtualItems.some((item) => item.force_clear_enchant);
      const items = [];
      if (
        slotRes.equipped &&
        (!globalAffixesEnabled || !replacedBaseKeys.has(buildVariantRuleBaseKey(slotRes.equipped)))
      ) {
        items.push({ ...slotRes.equipped, is_equipped: true });
      }
      if (
        pairedSlotRes?.equipped &&
        (selectedForSlot.has(pairedSlotRes.equipped.uid) || globalAffixesEnabled) &&
        !items.some((item) => String(item.uid) === String(pairedSlotRes.equipped?.uid)) &&
        (!globalAffixesEnabled ||
          !replacedBaseKeys.has(buildVariantRuleBaseKey(pairedSlotRes.equipped)))
      ) {
        const shouldStripEnchant =
          hasForceClearEnchantRule &&
          selectedForSlot.has(pairedSlotRes.equipped.uid);
        const payloadItem =
          globalAffixesEnabled && selectedForSlot.has(pairedSlotRes.equipped.uid)
            ? stripAffixesForPayload(pairedSlotRes.equipped)
            : shouldStripEnchant
              ? stripEnchantForPayload(pairedSlotRes.equipped)
              : pairedSlotRes.equipped;
        items.push({ ...payloadItem, is_equipped: false });
      }
      const alternativeSources = [slotRes, pairedSlotRes].filter(Boolean) as typeof slotRes[];
      for (const source of alternativeSources) {
        if (!source.alternatives) continue;
        items.push(
          ...source.alternatives
            .filter(
              (alt) =>
                !globalAffixesEnabled ||
                replacedBaseKeys.size === 0 ||
                !replacedBaseKeys.has(buildVariantRuleBaseKey(alt))
            )
            .map((alt) => {
              const isSelected = selectedForSlot.has(alt.uid);
              const shouldStripEnchant =
                hasForceClearEnchantRule &&
                isSelected;
              const payloadItem = globalAffixesEnabled && isSelected
                ? stripAffixesForPayload(alt)
                : shouldStripEnchant
                  ? stripEnchantForPayload(alt)
                  : alt;
              return { ...payloadItem, is_equipped: false };
            })
        );
      }
      if (globalAffixesEnabled) {
        items.push(...groupedVirtualItems.map((item) => ({ ...item, is_equipped: false })));
      }
      const deduped = Array.from(
        new Map(items.map((item) => [String(item.uid), item] as const)).values()
      );
      if (deduped.length > 0) result[slot] = deduped.map((item) => markSingle(markLeftOut(item)));
    }
    return result;
  }, [
    globalAffixesEnabled,
    leftOutEquipped,
    localItems,
    maxUpgrade,
    resolved,
    savedVariantCopiesBySlot,
    selectedUids,
  ]);

  // Fetch combo count whenever selection changes
  useEffect(() => {
    const requestSeq = ++comboRequestSeqRef.current;
    const selectedItemsForSubmit = buildSelectedUidsJson();
    const hasRawGearSelection = Object.values(selectedUids).some((uids) => uids.size > 0);
    const hasGearSelection = Object.values(selectedItemsForSubmit).some((uids) => uids.length > 0);
    const hasSetupCompare = talentBuilds.length > 1 || traitChoices.length > 0;
    if (!resolved || (!hasRawGearSelection && !hasSetupCompare)) {
      setComboCount(0);
      setComboComputing(false);
      setComboCountComputed(false);
      setComboLimitReached(false);
      setComboError('');
      return;
    }
    // Keep the previous value while a selection is being normalized against a
    // freshly resolved item list instead of flashing back to zero.
    if (!hasGearSelection && !hasSetupCompare) {
      setComboComputing(true);
      setComboCountComputed(false);
      setComboLimitReached(false);
      setComboError('');
      return;
    }

    setComboComputing(true);
    setComboCountComputed(false);
    setComboLimitReached(false);
    setComboError('');

    const controller = new AbortController();
    const calculateComboCount = async () => {
      try {
        const useMatrix = isMultiConsumablesEnabledNow();
        const storedFlasks = filterMatrixTokens(
          readStoredMatrixTokens('whylowdps_matrix_flasks'),
          flasks
        );
        const storedFoods = filterMatrixTokens(
          readStoredMatrixTokens('whylowdps_matrix_foods'),
          foods
        );
        const storedPotions = filterMatrixTokens(
          readStoredMatrixTokens('whylowdps_matrix_potions'),
          potions
        );
        const storedAugments = filterMatrixTokens(
          readStoredMatrixTokens('whylowdps_matrix_augments'),
          augments
        );
        const storedTempEnchants = filterMatrixTokens(
          readStoredMatrixTokens('whylowdps_matrix_temp_enchants'),
          tempEnchants
        );
        const hasStoredMatrix =
          storedFlasks.length > 0 ||
          storedFoods.length > 0 ||
          storedPotions.length > 0 ||
          storedAugments.length > 0 ||
          storedTempEnchants.length > 0;
        const res = await fetch(`${API_URL}/api/top-gear/combo-count`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            simc_input: buildSubmitInput(),
            selected_items: selectedItemsForSubmit,
            items_by_slot: buildItemsBySlotJson(),
            max_upgrade: maxUpgrade,
            copy_enchants: globalAffixesEnabled ? false : copyEnchants,
            ...(maxCombinations != null ? { max_combinations: maxCombinations } : {}),
            ...(talentBuilds.length > 1
              ? {
                  talent_builds: talentBuilds.map((tb) => ({
                    name: tb.name,
                    talent_string: tb.talentString,
                  })),
                }
              : {}),
            ...(traitChoices.length > 0 ? { expansion_trait_choices: traitChoices } : {}),
            catalyst,
            ...(catalystCharges != null ? { catalyst_charges: catalystCharges } : {}),
            ...(useMatrix && hasStoredMatrix
              ? {
                  consumable_matrix_flasks: storedFlasks,
                  consumable_matrix_foods: storedFoods,
                  consumable_matrix_potions: storedPotions,
                  consumable_matrix_augmentations: storedAugments,
                  consumable_matrix_temporary_enchants: storedTempEnchants,
                }
              : {}),
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          if (requestSeq !== comboRequestSeqRef.current) return;
          setComboCount(0);
          setComboComputing(false);
          setComboCountComputed(false);
          setComboLimitReached(false);
          setComboError("Couldn't count the combinations. Try selecting fewer items.");
          return;
        }
        const data = await res.json();
        if (requestSeq !== comboRequestSeqRef.current) return;
        const count = data.combo_count ?? 0;
        const configuredLimit = maxCombinations ?? 500;
        const limitReached = data.limit_reached === true || count > configuredLimit;
        setComboCount(count);
        setComboComputing(false);
        setComboCountComputed(true);
        setComboLimitReached(limitReached);
        setComboError(
          limitReached
            ? `Cannot start a simulation: ${count.toLocaleString()} combinations exceeds the configured limit of ${configuredLimit.toLocaleString()}. Please deselect some items.`
            : data.error ?? ''
        );
      } catch (e: unknown) {
        if (e instanceof Error && e.name !== 'AbortError') {
          if (requestSeq !== comboRequestSeqRef.current) return;
          setComboCount(0);
          setComboComputing(false);
          setComboCountComputed(false);
          setComboLimitReached(false);
          setComboError("Couldn't count the combinations. Try selecting fewer items.");
        }
      }
    };
    const timer = window.setTimeout(() => {
      void calculateComboCount();
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedUids,
    resolved,
    localItems,
    maxUpgrade,
    copyEnchants,
    globalAffixesEnabled,
    maxCombinations,
    talentBuilds,
    traitChoices,
    catalyst,
    catalystCharges,
    hasConsumableMatrix,
    matrixFlasks,
    matrixFoods,
    matrixPotions,
    matrixAugments,
    matrixTempEnchants,
    flasks,
    foods,
    potions,
    augments,
    tempEnchants,
    buildSelectedUidsJson,
    buildSubmitInput,
    buildItemsBySlotJson,
  ]);

  const buildPayload = useCallback(
    () => {
      const useMatrix = isMultiConsumablesEnabledNow();
      const storedFlasks = filterMatrixTokens(
        readStoredMatrixTokens('whylowdps_matrix_flasks'),
        flasks
      );
      const storedFoods = filterMatrixTokens(
        readStoredMatrixTokens('whylowdps_matrix_foods'),
        foods
      );
      const storedPotions = filterMatrixTokens(
        readStoredMatrixTokens('whylowdps_matrix_potions'),
        potions
      );
      const storedAugments = filterMatrixTokens(
        readStoredMatrixTokens('whylowdps_matrix_augments'),
        augments
      );
      const storedTempEnchants = filterMatrixTokens(
        readStoredMatrixTokens('whylowdps_matrix_temp_enchants'),
        tempEnchants
      );
      return {
        simc_input: buildSubmitInput(),
        selected_items: buildSelectedUidsJson(),
        items_by_slot: buildItemsBySlotJson(),
        max_upgrade: maxUpgrade,
        copy_enchants: globalAffixesEnabled ? false : copyEnchants,
        ...(maxCombinations != null ? { max_combinations: maxCombinations } : {}),
        ...(talentBuilds.length > 1
          ? {
              talent_builds: talentBuilds.map((tb) => ({
                name: tb.name,
                talent_string: tb.talentString,
              })),
            }
          : {}),
        ...(traitChoices.length > 0 ? { expansion_trait_choices: traitChoices } : {}),
        catalyst,
        ...(catalystCharges != null ? { catalyst_charges: catalystCharges } : {}),
        ...(useMatrix
          ? {
              consumable_matrix_flasks: storedFlasks,
              consumable_matrix_foods: storedFoods,
              consumable_matrix_potions: storedPotions,
              consumable_matrix_augmentations: storedAugments,
              consumable_matrix_temporary_enchants: storedTempEnchants,
            }
          : {}),
      };
    },
    [buildSubmitInput, buildSelectedUidsJson, maxUpgrade, copyEnchants, globalAffixesEnabled, maxCombinations, talentBuilds, traitChoices, catalyst, catalystCharges, flasks, foods, potions, augments, tempEnchants, buildItemsBySlotJson],
  );

  const isEmbellishmentComboError =
    /embellished|limited-effect crafted modifiers/i.test(comboError);
  const pageLevelError = isEmbellishmentComboError ? '' : comboError;

  const validate = useCallback(() => {
    if (!resolved) return 'No gear resolved';
    if (comboComputing || !comboCountComputed) {
      return comboError || 'Combination count is still being computed. Please wait.';
    }
    if (comboLimitReached) {
      return comboError || 'Cannot start a simulation: the combination count exceeds the configured limit.';
    }
    if (comboCount === 0) return 'No valid combinations found.';
    if (pageLevelError) return pageLevelError;
    return null;
  }, [
    resolved,
    pageLevelError,
    comboComputing,
    comboCountComputed,
    comboLimitReached,
    comboError,
    comboCount,
  ]);

  const { submit, submitting, error, buttonLabel } = useSimSubmit({
    endpoint: '/api/top-gear/sim',
    consumablesCustomized: true,
    buildPayload,
    validate,
    simAgain: {
      pageKey: TOP_GEAR_SIM_AGAIN_KEY,
      captureState: () => ({
        simcInput,
        selectedUids: Object.fromEntries(
          Object.entries(selectedUids).map(([slot, values]) => [slot, [...values]])
        ),
        leftOutEquipped,
        localItems,
        savedVariantCopiesBySlot,
        savedVariantRuleState,
        globalAffixesEnabled,
        maxUpgrade,
        copyEnchants,
        catalyst,
        catalystCharges,
        compareConsumables: isMultiConsumablesEnabledNow(),
        matrixFlasks: readStoredMatrixTokens('whylowdps_matrix_flasks'),
        matrixFoods: readStoredMatrixTokens('whylowdps_matrix_foods'),
        matrixPotions: readStoredMatrixTokens('whylowdps_matrix_potions'),
        matrixAugments: readStoredMatrixTokens('whylowdps_matrix_augments'),
        matrixTempEnchants: readStoredMatrixTokens('whylowdps_matrix_temp_enchants'),
        traitChoices,
      }),
    },
  });

  const handleSubmit = useCallback((threadsOverride?: number) => {
    void submit({ threadsOverride });
  }, [submit]);
  const hasSimcInput = simcInput.trim().length >= 10;
  const submitDisabled =
    submitting ||
    !!pageLevelError ||
    !resolved ||
    comboComputing ||
    !comboCountComputed ||
    comboLimitReached ||
    comboCount === 0;

  return (
    <div className="mobile-page-bottom space-y-6 pb-28">
      {returnNotice ? (
        <SimReturnNotice
          title={returnNotice.title}
          message={returnNotice.message}
          onDismiss={() => setReturnNotice(null)}
        />
      ) : null}
      <div data-tour="top-gear-options" className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row">
        <ToggleOptionCard
          checked={globalAffixesEnabled}
          onToggle={() => setGlobalAffixesEnabled(!globalAffixesEnabled)}
          title="Global Enchants & Gems"
          description="Manage enchants and gems centrally with Enchant & Gem Rules"
        />
        <ToggleOptionCard
          checked={globalAffixesEnabled ? false : copyEnchants}
          onToggle={() => {
            if (globalAffixesEnabled) return;
            setCopyEnchants(!copyEnchants);
          }}
          disabled={globalAffixesEnabled}
          title="Copy Enchants/Gems"
          description={
            globalAffixesEnabled
              ? 'Disabled while Global Enchants & Gems is enabled because central rules override affixes'
              : "Apply equipped enchants and gems to items that don't have one"
          }
        />
        <ToggleOptionCard
          checked={maxUpgrade}
          onToggle={() => setMaxUpgrade(!maxUpgrade)}
          title="Sim Highest Upgrade"
          description="Treat all selected gear as their maximum upgrade level"
        />
        {catalystCharges != null && catalystCharges > 0 && (
          <div className="flex flex-1 items-center gap-3">
            <ToggleOptionCard
              checked={catalyst}
              onToggle={() => setCatalyst(!catalyst)}
              title="Revival Catalyst"
              description="Convert highest item per slot"
              activeClassName="bg-purple-500"
              activeKnobClassName="bg-white"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={10}
                value={catalystCharges}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!isNaN(v) && v >= 0) setCatalystCharges(v);
                }}
                className="input-field !w-12 !px-1.5 !py-0.5 text-center !text-xs"
              />
              <span className="text-xs text-zinc-400">charges</span>
            </div>
          </div>
        )}
          <button
            type="button"
            onClick={() => {
              setCopyEnchants(
                getAppDefaultOption('topgear.copyEnchants', { characterKey: characterDefaultsKey })
              );
              setGlobalAffixesEnabled(
                getAppDefaultOption('topgear.globalAffixes', { characterKey: characterDefaultsKey })
              );
              setMaxUpgrade(
                getAppDefaultOption('topgear.maxUpgrade', { characterKey: characterDefaultsKey })
              );
              setCatalyst(
                getAppDefaultOption('topgear.catalyst', { characterKey: characterDefaultsKey })
              );
            }}
            className="shrink-0 self-start btn-sm"
          >
            Apply defaults
          </button>
        </div>
      </div>

      {resolved && (
        <ExpansionTraitSection
          traits={expansionTraits}
          ticked={tickedTraits}
          onChange={setTickedTraits}
        />
      )}

      <div data-tour="top-gear-items">
        {resolved ? (
          <TopGearItemSelector
            resolved={resolved}
            selectedUids={selectedUids}
            onSelectionChange={setSelectedUids}
            leftOutEquipped={leftOutEquipped}
            onLeftOutEquippedChange={setLeftOutEquipped}
            onResolvedChange={setResolved}
            weaponCopies={countedCopies(localItems)}
            onItemAdded={(slot, simcString, origin, copies) =>
              setLocalItems((prev) => [
                ...prev,
                { slot, simc_string: simcString, origin, ...copies },
              ])
            }
            onItemCopiesChange={(simcString, change) =>
              setLocalItems((prev) => changeCopies(prev, simcString, change))
            }
            onItemRemoved={(simcString) =>
              setLocalItems((prev) => prev.filter((item) => item.simc_string !== simcString))
            }
            onVariantCopiesChange={setSavedVariantCopiesBySlot}
            onVariantRuleStateChange={setSavedVariantRuleState}
            savedVariantCopiesBySlot={savedVariantCopiesBySlot}
            savedVariantRuleState={savedVariantRuleState}
            savedVariantCount={Object.values(savedVariantCopiesBySlot).reduce(
              (sum, list) => sum + list.length,
              0
            )}
            globalAffixesEnabled={globalAffixesEnabled}
            maxUpgrade={maxUpgrade}
            copyEnchants={copyEnchants}
            specName={resolved.character.spec}
            comboCount={comboCount}
            comboComputing={comboComputing}
            comboLimitReached={comboLimitReached}
            comboError={comboError}
          />
        ) : (
          <p className="py-6 text-center text-sm text-muted">
            {resolving
              ? 'Resolving gear...'
              : 'Paste your SimC export above to see gear options.'}
          </p>
        )}
      </div>

      <ErrorAlert message={pageLevelError || error} />

      <div className="mobile-safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-50 ml-[var(--sidebar-width)] px-3 pb-4 pt-6 transition-[margin-left] duration-200 md:px-4 xl:px-10 2xl:px-16">
        <div
          className="mx-auto w-full min-w-0"
          style={{
            maxWidth: 'min(2200px, calc(100vw - var(--sidebar-width) - 1.5rem))',
          }}
        >
          <div className="pointer-events-auto bg-gradient-to-t from-[#111] via-[#111] to-transparent pt-6">
            <div ref={registerBottomBar}><SimulationLaunchButton
              onSubmit={handleSubmit}
              dataTour="top-gear-submit"
              disabled={submitDisabled}
              submitting={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  Starting sim…
                </>
              ) : resolving ? (
                'Resolving gear...'
              ) : resolved && !comboComputing && !comboError && comboCount === 0 ? (
                'Select items to compare'
              ) : hasSimcInput ? (
                buttonLabel('Find Top Gear')
              ) : (
                'Find Top Gear'
              )}
            </SimulationLaunchButton></div>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import ErrorAlert from '../components/ErrorAlert';
import { useAuth } from '../components/AuthContext';
import { useSimContext } from '../components/SimContext';
import { API_URL, fetchJson, listCharacterProfiles } from '../lib/api';
import {
  buildGearItemUid,
  slotCandidatesFromWishlistSlot,
  slotFromInventoryType,
} from '../lib/gear-utils';
import { sourceTypeText } from '../lib/drop-source-kinds';
import { getRoadmapStatus, type RoadmapStatus, type RoadmapStatusResult } from '../lib/roadmap';
import { QUALITY_COLORS, useItemInfo } from '../lib/useItemInfo';
import { useWowheadTooltips } from '../lib/useWowheadTooltips';
import { SLOT_LABELS, type ResolveGearResponse, type ResolvedItem } from '../lib/types';
import { setSimAgainState } from '../lib/sim-return';
import { parseCharacterInfo } from '../../lib/simc-parser';
import type { Instance } from '../drop-finder/types';
import {
  WISHLIST_STORAGE_KEY,
  buildWishlistOwnerKey,
  clearDropWishlist,
  getWishlistItemLevel,
  listWishlistOwners,
  loadWishlist,
  parseWishlistOwnerKey,
  removeFromWishlist,
  removeRoadmapEntry,
  setRoadmapCompleted,
  type WishlistItem,
  type WishlistOwnerSummary,
} from '../lib/wishlist';
import WishlistRow from './WishlistRow';

type SelectedItemsMap = Record<string, string[]>;
type BnetCharacter = {
  name?: string;
  realm?: string;
  region?: string;
  class?: string;
  className?: string;
  character_class?: { name?: string };
};

function makeUid(
  itemId: number,
  bonusIds: number[],
  origin: string,
  slot: string,
  enchantId = 0,
  gemId = 0
): string {
  return buildGearItemUid({
    item_id: itemId,
    bonus_ids: bonusIds,
    origin,
    slot,
    includeIlevel: false,
    enchant_id: enchantId,
    gem_id: gemId,
  });
}

function slotCandidates(item: WishlistItem): string[] {
  if (item.inventory_type === 11) return ['finger1', 'finger2'];
  if (item.inventory_type === 12) return ['trinket1', 'trinket2'];
  const mapped = slotFromInventoryType(item.inventory_type);
  if (mapped) return [mapped];
  return slotCandidatesFromWishlistSlot(item.wishlist_slot || '');
}

function groupLabel(item: WishlistItem): string {
  if (item.roadmap_source === 'owned-upgrade') return 'Crest upgrades';
  return item.instance_name || sourceTypeText(item.source_type || '') || 'Other';
}

function slotGroupLabel(item: WishlistItem): string {
  const slot = slotCandidates(item)[0];
  // Rings and trinkets fit either slot, so leave out the number.
  if (slot) return (SLOT_LABELS[slot] || slot).replace(/ \d$/, '');
  return (item.wishlist_slot || '').replace(/[_-]+/g, ' ').trim() || 'Other';
}

async function resolveSimcInputForOwner(opts: {
  selectedOwnerKey: string;
  activeOwnerKey: string;
  activeSimcInput: string;
}): Promise<string> {
  if (opts.selectedOwnerKey === opts.activeOwnerKey && opts.activeSimcInput.trim()) {
    return opts.activeSimcInput.trim();
  }
  const parsed = parseWishlistOwnerKey(opts.selectedOwnerKey);
  if (!parsed.name || !parsed.realm || !parsed.region) return opts.activeSimcInput.trim();
  const profiles = await listCharacterProfiles({
    name: parsed.name,
    realm: parsed.realm,
    region: parsed.region,
  });
  const latest = [...profiles].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return latest?.simc_input?.trim() || opts.activeSimcInput.trim();
}

function useResolvedGear(simcInput: string): ResolveGearResponse | null {
  const [resolved, setResolved] = useState<ResolveGearResponse | null>(null);

  useEffect(() => {
    if (simcInput.trim().length < 10) {
      setResolved(null);
      return;
    }
    let cancelled = false;
    setResolved(null);
    fetchJson<ResolveGearResponse>(`${API_URL}/api/gear/resolve`, {
      method: 'POST',
      body: JSON.stringify({ simc_input: simcInput, max_upgrade: false, catalyst: false }),
    })
      .then((result) => {
        if (!cancelled) setResolved(result);
      })
      .catch(() => {
        if (!cancelled) setResolved(null);
      });
    return () => {
      cancelled = true;
    };
  }, [simcInput]);

  return resolved;
}

const STATUS_SECTIONS: Record<RoadmapStatus, { title: string; note: string }> = {
  to_obtain: {
    title: 'To obtain',
    note: 'Not in your gear yet. Check an item off when you get it.',
  },
  ready_to_upgrade: {
    title: 'Ready to upgrade',
    note: 'You own these. Sim the crests in Crest Upgrades.',
  },
  complete: { title: 'Complete', note: 'Already in your gear, or checked off by you.' },
};

export default function WishlistPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { lightMode } = useAuth();
  const { simcInput, setSimcInput } = useSimContext();
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [owners, setOwners] = useState<WishlistOwnerSummary[]>([]);
  const [bnetCharacters, setBnetCharacters] = useState<BnetCharacter[]>([]);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [groupBy, setGroupBy] = useState<'instance' | 'slot'>('instance');
  const [preparingTopGear, setPreparingTopGear] = useState(false);
  const [error, setError] = useState('');

  const characterInfo = useMemo(() => parseCharacterInfo(simcInput), [simcInput]);
  const activeCharacterOwnerKey = useMemo(() => {
    if (characterInfo?.kind === 'character') {
      return buildWishlistOwnerKey({
        name: characterInfo.name,
        realm: characterInfo.server,
        region: characterInfo.region,
        className: characterInfo.className,
      });
    }
    return buildWishlistOwnerKey({});
  }, [characterInfo]);

  const requestedOwnerKey = (searchParams.get('owner') || '').trim().toLowerCase();
  const [selectedOwnerKey, setSelectedOwnerKey] = useState(activeCharacterOwnerKey);
  useEffect(() => {
    setSelectedOwnerKey(requestedOwnerKey || activeCharacterOwnerKey);
  }, [activeCharacterOwnerKey, requestedOwnerKey]);

  const selectedOwnerSummary = useMemo(
    () => owners.find((owner) => owner.key === selectedOwnerKey) || null,
    [owners, selectedOwnerKey]
  );
  const canGenerateForSelectedOwner =
    selectedOwnerKey === activeCharacterOwnerKey || !!selectedOwnerSummary?.name;
  const hasSimSource = !!simcInput.trim() || !!selectedOwnerSummary?.name;
  const activeSimcInput = selectedOwnerKey === activeCharacterOwnerKey ? simcInput : '';
  const resolved = useResolvedGear(activeSimcInput);

  const itemQueries = useMemo(
    () =>
      wishlist.map((item) => ({
        item_id: item.item_id,
        bonus_ids: item.bonus_ids || (item.wishlist_bonus_id ? [item.wishlist_bonus_id] : []),
      })),
    [wishlist]
  );
  const itemInfoMap = useItemInfo(itemQueries);
  useWowheadTooltips([itemInfoMap]);

  const refreshWishlist = useCallback(() => {
    setOwners(listWishlistOwners());
    setWishlist(loadWishlist(selectedOwnerKey));
  }, [selectedOwnerKey]);

  useEffect(() => {
    refreshWishlist();
    const onStorage = (event: StorageEvent) => {
      if (event.key === WISHLIST_STORAGE_KEY) refreshWishlist();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshWishlist]);

  useEffect(() => setWishlist(loadWishlist(selectedOwnerKey)), [selectedOwnerKey]);

  useEffect(() => {
    if (lightMode) {
      setBnetCharacters([]);
      return;
    }
    let cancelled = false;
    fetchJson<{ characters?: BnetCharacter[] } | BnetCharacter[]>(
      `${API_URL}/api/bnet/user/characters`
    )
      .then((response) => {
        if (cancelled) return;
        const list = Array.isArray(response) ? response : response?.characters || [];
        setBnetCharacters(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setBnetCharacters([]);
      });
    return () => {
      cancelled = true;
    };
  }, [lightMode]);

  useEffect(() => {
    let cancelled = false;
    fetchJson<Instance[]>(`${API_URL}/api/instances`)
      .then((response) => {
        if (!cancelled) setInstances(Array.isArray(response) ? response : []);
      })
      .catch(() => {
        if (!cancelled) setInstances([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectorOwners = useMemo(() => {
    const byKey = new Map<string, WishlistOwnerSummary>();
    for (const owner of owners) byKey.set(owner.key, owner);
    for (const char of bnetCharacters) {
      const name = (char.name || '').trim();
      const realm = (char.realm || '').trim();
      const region = (char.region || '').trim();
      if (!name || !realm || !region) continue;
      const className =
        (char.className || '').trim() ||
        (char.class || '').trim() ||
        (char.character_class?.name || '').trim();
      const key = buildWishlistOwnerKey({ name, realm, region, className });
      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          count: loadWishlist(key).length,
          name,
          realm,
          region,
          className: className || undefined,
          label: name,
        });
      }
    }
    if (!byKey.has(activeCharacterOwnerKey)) {
      byKey.set(activeCharacterOwnerKey, {
        key: activeCharacterOwnerKey,
        label: characterInfo?.kind === 'character' ? characterInfo.name : 'Active character',
        count: loadWishlist(activeCharacterOwnerKey).length,
      });
    }
    if (selectedOwnerKey && !byKey.has(selectedOwnerKey)) {
      const parsed = parseWishlistOwnerKey(selectedOwnerKey);
      byKey.set(selectedOwnerKey, {
        key: selectedOwnerKey,
        label: parsed.name || 'Selected character',
        count: loadWishlist(selectedOwnerKey).length,
        name: parsed.name || undefined,
        realm: parsed.realm || undefined,
        region: parsed.region || undefined,
      });
    }
    return [...byKey.values()].sort((a, b) => {
      const aIsGlobal = a.key === 'global';
      const bIsGlobal = b.key === 'global';
      if (aIsGlobal && !bIsGlobal) return -1;
      if (!aIsGlobal && bIsGlobal) return 1;
      if (a.count !== b.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [activeCharacterOwnerKey, bnetCharacters, characterInfo, owners, selectedOwnerKey]);

  const statusById = useMemo(() => {
    const map = new Map<string, RoadmapStatusResult>();
    for (const entry of wishlist) {
      if (entry.roadmap_id) {
        map.set(entry.roadmap_id, getRoadmapStatus(entry, resolved, []));
      }
    }
    return map;
  }, [resolved, wishlist]);

  const statusEntries = useMemo(
    () =>
      wishlist.map((entry) => ({
        entry,
        status: statusById.get(entry.roadmap_id || '') || { status: 'to_obtain' as const },
      })),
    [statusById, wishlist]
  );
  const toObtainEntries = statusEntries.filter(({ status }) => status.status === 'to_obtain');
  const readyEntries = statusEntries.filter(({ status }) => status.status === 'ready_to_upgrade');
  const completeEntries = statusEntries.filter(({ status }) => status.status === 'complete');
  const dropEntries = wishlist.filter((entry) => entry.roadmap_source !== 'owned-upgrade');
  const toObtainDropEntries = toObtainEntries.filter(
    ({ entry }) => entry.roadmap_source !== 'owned-upgrade'
  );

  const buildTopGearRestoreState = useCallback(
    async (entries: WishlistItem[]) => {
      const effectiveSimcInput = await resolveSimcInputForOwner({
        selectedOwnerKey,
        activeOwnerKey: activeCharacterOwnerKey,
        activeSimcInput: simcInput,
      });
      if (!effectiveSimcInput || entries.length === 0) return null;

      const resolvedGear = await fetchJson<ResolveGearResponse>(`${API_URL}/api/gear/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          simc_input: effectiveSimcInput,
          max_upgrade: false,
          catalyst: false,
        }),
      });
      const selectedItems: SelectedItemsMap = {};
      const nextResolved: ResolveGearResponse = {
        ...resolvedGear,
        slots: Object.fromEntries(
          Object.entries(resolvedGear.slots).map(([slot, slotResult]) => [
            slot,
            {
              ...slotResult,
              equipped: slotResult.equipped ? { ...slotResult.equipped } : null,
              alternatives: [...slotResult.alternatives],
            },
          ])
        ),
      };

      for (const wish of entries) {
        const slots = slotCandidates(wish).filter((slot) => !!nextResolved.slots[slot]);
        if (slots.length === 0) continue;
        const bonusIds = Array.isArray(wish.bonus_ids) ? wish.bonus_ids : [];
        const finalBonusIds =
          bonusIds.length > 0 ? bonusIds : wish.wishlist_bonus_id ? [wish.wishlist_bonus_id] : [];
        const itemLevel = getWishlistItemLevel(wish);
        const simcString =
          finalBonusIds.length > 0
            ? `,id=${wish.item_id},bonus_id=${finalBonusIds.join('/')},ilevel=${itemLevel}`
            : `,id=${wish.item_id},ilevel=${itemLevel}`;

        for (const slot of slots) {
          const uid = makeUid(wish.item_id, finalBonusIds, 'bags', slot);
          const slotResult = nextResolved.slots[slot];
          const exists =
            slotResult?.equipped?.uid === uid ||
            slotResult?.alternatives?.some((item) => item.uid === uid);
          if (!exists) {
            const itemInfo = itemInfoMap[wish.item_id];
            const quality = typeof itemInfo?.quality === 'number' ? itemInfo.quality : wish.quality;
            const qualityColor = QUALITY_COLORS[quality] ?? QUALITY_COLORS[quality >= 5 ? 5 : 2];
            const newItem: ResolvedItem = {
              uid,
              slot,
              item_id: wish.item_id,
              ilevel: itemLevel,
              simc_string: simcString,
              origin: 'bags',
              bonus_ids: finalBonusIds,
              enchant_id: 0,
              gem_id: 0,
              name: wish.name,
              icon: itemInfo?.icon || wish.icon || '',
              quality,
              quality_color: qualityColor,
              tag: 'Wishlist',
              upgrade: wish.wishlist_upgrade_label || itemInfo?.upgrade || '',
              sockets: 0,
              enchant_name: '',
              gem_name: '',
              gem_icon: '',
              encounter: wish.encounter,
              instance_name: wish.instance_name,
              source_type: wish.source_type,
              inventory_type: wish.inventory_type,
            };
            slotResult.alternatives.push(newItem);
          }
          if (!selectedItems[slot]) selectedItems[slot] = [];
          if (!selectedItems[slot].includes(uid)) selectedItems[slot].push(uid);
        }
      }

      return {
        simcInput: effectiveSimcInput,
        selectedUids: selectedItems,
        localItems: [],
        maxUpgrade: false,
        copyEnchants: true,
        catalyst: false,
        catalystCharges: null,
        resolved: nextResolved,
      };
    },
    [activeCharacterOwnerKey, itemInfoMap, selectedOwnerKey, simcInput]
  );

  const handleSimulateDrops = useCallback(async () => {
    if (!hasSimSource) {
      setError('Load a SimC export or select a character with a saved profile.');
      return;
    }
    if (!canGenerateForSelectedOwner) {
      setError('Select a character with a saved profile first.');
      return;
    }
    if (toObtainDropEntries.length === 0) {
      setError('There are no items waiting to be obtained.');
      return;
    }

    setPreparingTopGear(true);
    setError('');
    try {
      const state = await buildTopGearRestoreState(toObtainDropEntries.map(({ entry }) => entry));
      if (!state) {
        setError('Could not prepare the drop simulation.');
        return;
      }
      if (state.simcInput) setSimcInput(state.simcInput);
      setSimAgainState('top-gear', state);
      router.push('/top-gear');
    } catch {
      setError("Couldn't prepare the drop sim. Try again.");
    } finally {
      setPreparingTopGear(false);
    }
  }, [
    buildTopGearRestoreState,
    canGenerateForSelectedOwner,
    hasSimSource,
    router,
    setSimcInput,
    toObtainDropEntries,
  ]);

  const groupedEntries = useCallback(
    (entries: { entry: WishlistItem; status: RoadmapStatusResult }[]) => {
      const map = new Map<string, { entry: WishlistItem; status: RoadmapStatusResult }[]>();
      for (const item of entries) {
        const key = groupBy === 'slot' ? slotGroupLabel(item.entry) : groupLabel(item.entry);
        const list = map.get(key) || [];
        list.push(item);
        map.set(key, list);
      }
      return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
    },
    [groupBy]
  );

  const renderStatusSection = (
    status: RoadmapStatus,
    entries: { entry: WishlistItem; status: RoadmapStatusResult }[]
  ) => {
    if (entries.length === 0) return null;
    const { title, note } = STATUS_SECTIONS[status];
    return (
      <section key={status} className="space-y-3">
        <div>
          <h2 className="section-title">
            {title} <span className="font-normal text-zinc-400 tabular-nums">{entries.length}</span>
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">{note}</p>
        </div>
        {groupedEntries(entries).map(([group, groupItems]) => (
          <div key={group} className="card overflow-hidden">
            <h3 className="border-border border-b px-4 py-2.5 text-sm font-semibold text-zinc-100">
              {group}
            </h3>
            <ul className="divide-border/60 divide-y">
              {groupItems.map(({ entry, status: itemStatus }) => (
                <WishlistRow
                  key={entry.roadmap_id || `${entry.item_id}:${getWishlistItemLevel(entry)}`}
                  entry={entry}
                  status={itemStatus}
                  itemInfo={itemInfoMap[entry.item_id]}
                  instances={instances}
                  slotName={groupBy === 'slot' ? undefined : slotGroupLabel(entry)}
                  hidePlace={groupBy === 'instance'}
                  onToggle={(completed) => {
                    if (!entry.roadmap_id) return;
                    setRoadmapCompleted(entry.roadmap_id, completed, selectedOwnerKey);
                    refreshWishlist();
                  }}
                  onRemove={() => {
                    if (entry.roadmap_id) {
                      removeRoadmapEntry(entry.roadmap_id, selectedOwnerKey);
                    } else {
                      removeFromWishlist(
                        entry.item_id,
                        selectedOwnerKey,
                        getWishlistItemLevel(entry)
                      );
                    }
                    refreshWishlist();
                  }}
                />
              ))}
            </ul>
          </div>
        ))}
      </section>
    );
  };

  return (
    <div className="mobile-page-bottom space-y-6 pb-28">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="page-title">Wishlist</h1>
          <p className="text-sm text-zinc-400">
            Items you saved in{' '}
            <Link href="/drop-finder" className="hover:text-gold text-zinc-300 underline">
              Drop Finder
            </Link>{' '}
            and{' '}
            <Link href="/upgrade-compare" className="hover:text-gold text-zinc-300 underline">
              Crest Upgrades
            </Link>
            .
          </p>
          {selectedOwnerKey !== activeCharacterOwnerKey ? (
            <p className="mt-1 text-xs text-amber-200/80">
              Load this character&apos;s SimC export to see which items they already have.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm text-zinc-300" htmlFor="roadmap-character">
            Character
          </label>
          <select
            id="roadmap-character"
            value={selectedOwnerKey}
            onChange={(event) => setSelectedOwnerKey(event.target.value)}
            className="field-sm"
          >
            {selectorOwners.map((owner) => (
              <option key={owner.key} value={owner.key}>
                {owner.label} ({owner.count})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (
                !confirm(
                  `Remove all ${dropEntries.length} drops from this wishlist? This can't be undone.`
                )
              )
                return;
              clearDropWishlist(selectedOwnerKey);
              refreshWishlist();
            }}
            className="h-10 rounded-lg bg-red-500/10 px-3 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20 disabled:pointer-events-none disabled:opacity-50 sm:h-8"
            disabled={dropEntries.length === 0}
          >
            Clear drops
          </button>
          <button
            type="button"
            onClick={() => void handleSimulateDrops()}
            disabled={
              preparingTopGear ||
              toObtainDropEntries.length === 0 ||
              !hasSimSource ||
              !canGenerateForSelectedOwner
            }
            className="btn-primary h-10 px-3 py-0 text-xs sm:h-8"
          >
            {preparingTopGear ? 'Preparing Top Gear…' : 'Sim drops in Top Gear'}
          </button>
        </div>
      </div>

      <ErrorAlert message={error} />

      {wishlist.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-zinc-300">Group by</span>
          <div className="flex gap-1">
            {(
              [
                ['instance', 'Dungeon/raid'],
                ['slot', 'Slot'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setGroupBy(mode)}
                aria-pressed={groupBy === mode}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  groupBy === mode
                    ? 'border-gold/40 bg-gold/[0.08] text-gold'
                    : 'border-border bg-surface-2 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {wishlist.length === 0 ? (
        <div className="card p-8 text-center text-sm text-zinc-400">
          Your wishlist is empty. Save drops from{' '}
          <Link href="/drop-finder" className="hover:text-gold text-zinc-200 underline">
            Drop Finder
          </Link>{' '}
          or upgrades from{' '}
          <Link href="/upgrade-compare" className="hover:text-gold text-zinc-200 underline">
            Crest Upgrades
          </Link>
          .
        </div>
      ) : (
        <div className="space-y-6">
          {renderStatusSection('to_obtain', toObtainEntries)}
          {renderStatusSection('ready_to_upgrade', readyEntries)}
          {renderStatusSection('complete', completeEntries)}
        </div>
      )}
    </div>
  );
}

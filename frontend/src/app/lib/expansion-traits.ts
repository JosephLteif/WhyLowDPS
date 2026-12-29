import { useEffect, useState } from 'react';
import { API_URL } from './api';

/** One option of a choice, such as a single rune. */
export interface ExpansionTraitEntry {
  id: number;
  name: string;
  icon: string;
}

export interface ExpansionTraitNode {
  id: number;
  /** Null while the character has not unlocked this choice. */
  equippedEntryId: number | null;
  entries: ExpansionTraitEntry[];
}

/** The temporary expansion power system of the current season, as far as it can be compared. */
export interface ExpansionTraits {
  name: string;
  /** False when the SimC export says nothing about the system. */
  inExport: boolean;
  nodes: ExpansionTraitNode[];
}

/** A choice a result was simulated with. The name is stored, so old results stay readable. */
export interface UsedExpansionTrait {
  name: string;
  icon: string;
  changed: boolean;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function parseEntry(raw: unknown): ExpansionTraitEntry | null {
  if (!isObject(raw) || typeof raw.id !== 'number') return null;
  return { id: raw.id, name: text(raw.name) || `Choice ${raw.id}`, icon: text(raw.icon) };
}

/** Null when there is nothing to compare. The setup then shows nothing at all. */
export function parseExpansionTraits(raw: unknown): ExpansionTraits | null {
  if (!isObject(raw) || raw.available !== true || !Array.isArray(raw.nodes)) return null;
  const nodes = raw.nodes.flatMap((node): ExpansionTraitNode[] => {
    if (!isObject(node) || typeof node.id !== 'number' || !Array.isArray(node.entries)) return [];
    const entries = node.entries
      .map(parseEntry)
      .filter((entry): entry is ExpansionTraitEntry => entry !== null);
    if (entries.length < 2) return [];
    const equipped = entries.find((entry) => entry.id === node.equipped_entry_id);
    return [{ id: node.id, equippedEntryId: equipped?.id ?? null, entries }];
  });
  const name = text(raw.name);
  if (nodes.length === 0 || !name) return null;
  return { name, inExport: raw.in_export === true, nodes };
}

/** The ticked ids that still mean something for this character and season. */
export function usableTraitChoices(traits: ExpansionTraits | null, ticked: number[]): number[] {
  if (!traits) return [];
  return traits.nodes.flatMap((node) =>
    node.equippedEntryId === null
      ? []
      : node.entries
          .map((entry) => entry.id)
          .filter((id) => id !== node.equippedEntryId && ticked.includes(id))
  );
}

/** How many setups the ticked choices make, the equipped one included. */
export function countTraitSetups(traits: ExpansionTraits | null, ticked: number[]): number {
  const usable = new Set(usableTraitChoices(traits, ticked));
  return (traits?.nodes ?? []).reduce(
    (count, node) => count * (1 + node.entries.filter((entry) => usable.has(entry.id)).length),
    1
  );
}

/** The choices stored with a result row, if they can be read. */
export function readUsedTraits(
  raw: unknown
): { name: string; choices: UsedExpansionTrait[] } | null {
  if (!isObject(raw) || !Array.isArray(raw.choices)) return null;
  const choices = raw.choices.flatMap((choice): UsedExpansionTrait[] =>
    isObject(choice) && text(choice.name)
      ? [{ name: text(choice.name), icon: text(choice.icon), changed: choice.changed === true }]
      : []
  );
  return choices.length > 0 ? { name: text(raw.name), choices } : null;
}

/** What the character can compare. Null while loading, when unavailable and on any error. */
export function useExpansionTraits(simcInput: string): ExpansionTraits | null {
  const [traits, setTraits] = useState<ExpansionTraits | null>(null);
  const input = simcInput.trim();

  useEffect(() => {
    if (input.length < 10) {
      setTraits(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let next: ExpansionTraits | null = null;
      try {
        const res = await fetch(`${API_URL}/api/top-gear/expansion-traits`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ simc_input: input }),
          signal: controller.signal,
        });
        if (res.ok) next = parseExpansionTraits(await res.json());
      } catch {
        // The comparison is optional, so the rest of the page goes on without it.
      }
      if (!controller.signal.aborted) setTraits(next);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input]);

  return traits;
}

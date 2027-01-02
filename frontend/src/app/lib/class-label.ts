import { CLASS_COLORS } from './types';

/** The class in a label such as "Frost Mage" or "death_knight", as "mage" or "death_knight". */
export function classKeyFromLabel(label: string | undefined): string | undefined {
  const normalized = label
    ?.trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '_');
  if (!normalized) return undefined;
  // Longest name first, so "demon hunter" is not read as "hunter".
  return Object.keys(CLASS_COLORS)
    .sort((a, b) => b.length - a.length)
    .find((name) => normalized === name || normalized.endsWith(`_${name}`));
}

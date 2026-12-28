export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

/**
 * One short sentence for a finished comparison in the history list. The counts
 * ignore the margin of error, so it says what simmed higher and not what is better.
 */
export function summarizeOutcome({
  simType,
  upgrades,
  downgrades,
}: {
  simType?: string | null;
  upgrades: number;
  downgrades: number;
}): string {
  const total = upgrades + downgrades;
  if (total === 0) return '';
  if (simType === 'droptimizer') {
    return upgrades === 0
      ? 'No drop simmed higher'
      : `${upgrades} of ${pluralize(total, 'drop')} simmed higher`;
  }
  return upgrades === 0
    ? 'Current gear simmed highest'
    : `${upgrades} of ${pluralize(total, 'combination')} simmed higher`;
}

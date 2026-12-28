export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

/** One short sentence for a finished comparison in the history list. */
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
      ? 'No upgrades in these drops'
      : `${upgrades} of ${pluralize(total, 'drop')} ${upgrades === 1 ? 'is an upgrade' : 'are upgrades'}`;
  }
  return upgrades === 0
    ? 'Current gear is best'
    : `${upgrades} of ${pluralize(total, 'combination')} ${upgrades === 1 ? 'is' : 'are'} better`;
}

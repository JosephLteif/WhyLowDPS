export interface DpsMetric {
  /** Name for the numbers in a result. */
  label: string;
  /** Decimals for gains in percent. A gain is a small part of a whole group's damage. */
  percentDigits: number;
}

export const OWN_DPS: DpsMetric = { label: 'DPS', percentDigits: 1 };
export const GROUP_DPS: DpsMetric = { label: 'Group DPS', percentDigits: 2 };

interface DpsMetricSource {
  result?: Record<string, unknown> | null;
  simc_input?: string;
}

/** Results say which number they use. Before that, the input says what SimC was asked for. */
export function getDpsMetric(job?: DpsMetricSource | null): DpsMetric {
  const isGroup = job?.result
    ? job.result.dps_metric === 'raid_dps'
    : /^\s*profileset_metric\s*=\s*raid_dps\b/m.test(job?.simc_input ?? '');
  return isGroup ? GROUP_DPS : OWN_DPS;
}

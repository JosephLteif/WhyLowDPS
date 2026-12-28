import { describe, expect, it } from 'vitest';
import { getDpsMetric, GROUP_DPS, OWN_DPS } from './dps-metric';
import { createSharedResultArtifact, parseSharedResultText } from './shared-result';

const input = 'evoker="A"\nprofileset_metric=raid_dps/dps\n';

describe('getDpsMetric', () => {
  it('uses what the result says, and own DPS for results from before the field', () => {
    expect(getDpsMetric({ result: { dps_metric: 'raid_dps' } })).toBe(GROUP_DPS);
    expect(getDpsMetric({ result: {} })).toBe(OWN_DPS);
    expect(getDpsMetric({ result: { dps_metric: 'something_new' } })).toBe(OWN_DPS);
    // The sim asked for group DPS, but SimC did not report it.
    expect(getDpsMetric({ result: {}, simc_input: input })).toBe(OWN_DPS);
  });

  it('reads the input while the sim is running', () => {
    expect(getDpsMetric({ result: null, simc_input: input })).toBe(GROUP_DPS);
    expect(getDpsMetric({ result: null, simc_input: 'mage="A"' })).toBe(OWN_DPS);
    expect(getDpsMetric(null)).toBe(OWN_DPS);
  });

  it('survives a shared result file', () => {
    const artifact = createSharedResultArtifact({
      id: 'job',
      status: 'done',
      progress: 100,
      result: { dps_metric: 'raid_dps', rotation: 'one_button' },
      error: null,
    });
    const { job } = parseSharedResultText(JSON.stringify(artifact));
    expect(getDpsMetric(job)).toBe(GROUP_DPS);
    expect(job.result?.rotation).toBe('one_button');
  });
});

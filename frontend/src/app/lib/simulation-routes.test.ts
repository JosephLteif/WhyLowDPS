import { describe, expect, it } from 'vitest';
import { simPageTitle, simulationTypeRoute } from './simulation-routes';

describe('simulationTypeRoute', () => {
  it('maps each simulation family to an existing launch surface', () => {
    expect(simulationTypeRoute('upgrade_compare')).toBe('/upgrade-compare');
    expect(simulationTypeRoute('trinket_tier_heatmap')).toBe('/upgrade/trinkets');
    expect(simulationTypeRoute('consumable_matrix')).toBe('/analysis/consumable-matrix');
    expect(simulationTypeRoute('stat_plot')).toBe('/analysis/stat-plot');
    expect(simulationTypeRoute('stat_weights')).toBe('/analysis/quick-weights');
    expect(simulationTypeRoute('top_gear_exact_stats')).toBe('/top-gear');
  });

  it('keeps unknown and external-buff results recoverable', () => {
    expect(simulationTypeRoute('external_buff_matrix')).toBe('/stat-weights');
    expect(simulationTypeRoute('future_simulation')).toBe('/quick-sim');
  });
});

describe('simPageTitle', () => {
  it('names every page that shows the shared setup', () => {
    expect(simPageTitle('/top-gear')).toBe('Top Gear');
    expect(simPageTitle('/upgrade/trinkets')).toBe('Trinkets');
    expect(simPageTitle('/upgrade-compare')).toBe('Crest Upgrades');
    expect(simPageTitle('/analysis/stat-plot')).toBe('Stat Plot');
    expect(simPageTitle('/analysis/something-new')).toBe('Simulation');
  });
});

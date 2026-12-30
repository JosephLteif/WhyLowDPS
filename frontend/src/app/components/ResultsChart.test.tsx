import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { abilityDisplayName } from '../lib/ability-name';
import ResultsChart from './ResultsChart';

vi.mock('../lib/useWowheadIcons', () => ({ useSpellIcons: () => new Map() }));
vi.mock('../lib/useWowheadTooltips', () => ({ useWowheadTooltips: () => undefined }));

describe('ResultsChart', () => {
  it('sizes the bars of an ability as shares of its own bar', () => {
    render(
      <ResultsChart
        dps={1000}
        abilities={[
          { name: 'pyroblast', portion_dps: 500, school: 'fire' },
          {
            name: 'lesser_ghoul',
            portion_dps: 250,
            school: 'shadow',
            children: [
              { name: 'claw', portion_dps: 200, school: 'physical' },
              { name: 'auto_attack_mh', portion_dps: 50, school: 'physical' },
            ],
          },
        ]}
      />
    );
    const widths = () => screen.getAllByTestId('ability-bar').map((bar) => bar.style.width);
    expect(widths()).toEqual(['100%', '50%']);

    const toggle = screen.getByRole('button', { name: 'Parts of Lesser Ghoul' });
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(widths()).toEqual(['100%', '50%', '40%', '10%']);
  });
});

describe('abilityDisplayName', () => {
  it.each([
    ['army_of_the_damned', 'Army of the Damned'],
    ['auto_attack_mh', 'Auto Attack (main hand)'],
    ['putrefy_aoe', 'Putrefy (AoE)'],
    ['claw', 'Claw'],
  ])('writes %s as %s', (token, name) => {
    expect(abilityDisplayName(token)).toBe(name);
  });
});

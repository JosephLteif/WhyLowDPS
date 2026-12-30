import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SIM_TYPE_LABELS } from '../../lib/sim-tracking';
import { NAV_SECTIONS, sectionPages } from '../sidebar/nav-items';
import SimTypeLabel, { SIM_TYPE_ICONS } from './SimTypeLabel';

describe('SimTypeLabel', () => {
  it('has an icon for every simulation type', () => {
    expect(Object.keys(SIM_TYPE_ICONS).sort()).toEqual(Object.keys(SIM_TYPE_LABELS).sort());
  });

  it('uses the sidebar icon of the page with the same name', () => {
    const pages = NAV_SECTIONS.flatMap(sectionPages);
    for (const [type, label] of Object.entries(SIM_TYPE_LABELS)) {
      const page = pages.find((candidate) => candidate.label === label);
      if (page) expect(SIM_TYPE_ICONS[type], label).toBe(page.icon);
    }
  });

  it('shortens long names and keeps the full one on hover', () => {
    render(<SimTypeLabel simType="trinket_tier_heatmap" />);
    expect(screen.getByText('Trinket / Tier')).toBeInTheDocument();
    expect(screen.getByTitle('Trinket / Tier Heatmaps')).toBeInTheDocument();
  });

  it('still names a type it does not know', () => {
    render(<SimTypeLabel simType="brand_new" />);
    expect(screen.getByText('brand new')).toBeInTheDocument();
  });
});

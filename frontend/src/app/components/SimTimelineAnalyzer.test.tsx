import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SimTimelineAnalyzer from './SimTimelineAnalyzer';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(256);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('SimTimelineAnalyzer DPS Timeline', () => {
  const dpsSeries = Array.from({ length: 360 }, (_, t) => ({ t, v: 1000 + t }));
  const cooldowns = [0.75, 90.4, 180.9, 302.3].map((t) => ({ t, spell_name: 'Cooldown' }));

  const renderChart = () =>
    render(<SimTimelineAnalyzer timeline={{ dps_series: dpsSeries, cooldown_events: cooldowns }} />)
      .container;

  it('keeps the time labels in order when cooldowns fall between DPS samples', () => {
    const labels = [
      ...renderChart().querySelectorAll(
        '.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value'
      ),
    ].map((label) => parseInt(label.textContent ?? '', 10));

    expect(labels.length).toBeGreaterThan(2);
    expect(labels).toEqual([...labels].sort((a, b) => a - b));
    expect(labels[0]).toBe(0);
    expect(labels.at(-1)).toBeGreaterThan(302);
  });

  it('draws the DPS line across the full width and cooldowns at their own time', () => {
    const container = renderChart();
    const path = container.querySelector('.recharts-line-curve')!.getAttribute('d')!;
    const xs = [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((match) => Number(match[1]));
    const start = xs[0];
    const end = xs.at(-1)!;
    // Plot area: 1000 wide, minus the 64px y-axis, -8px left and 14px right margins.
    expect(start).toBeCloseTo(56, 0);
    expect(end).toBeCloseTo(986, 0);

    const markers = [...container.querySelectorAll('.recharts-reference-dot-dot')].map((marker) =>
      Number(marker.getAttribute('cx'))
    );
    expect(markers).toHaveLength(cooldowns.length);
    markers.forEach((x, i) => {
      expect(x).toBeCloseTo(start + ((end - start) * cooldowns[i].t) / 359, 0);
    });
  });

  it('shows the hovered second in the tooltip, not a cooldown', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(256);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 1000, 256)
    );
    const container = renderChart();
    const x = 56 + (930 * 200) / 359;
    await act(async () => {
      fireEvent.mouseMove(container.querySelector('.recharts-wrapper')!, {
        clientX: x,
        clientY: 100,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(container.querySelector('.recharts-tooltip-wrapper')).toHaveTextContent(
      /^Time 200\.00sDPS : 1,200 DPS$/
    );
  });
});

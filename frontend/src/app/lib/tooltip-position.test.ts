import { describe, expect, it } from 'vitest';
import { chooseTooltipSide } from './tooltip-position';

describe('chooseTooltipSide', () => {
  it('uses the preferred side when the tooltip fits there', () => {
    expect(chooseTooltipSide({ top: 400, bottom: 480 }, 200, 900, 'top')).toBe('top');
    expect(chooseTooltipSide({ top: 400, bottom: 480 }, 200, 900, 'bottom')).toBe('bottom');
  });

  it('switches sides instead of running off the window', () => {
    expect(chooseTooltipSide({ top: 150, bottom: 230 }, 200, 900, 'top')).toBe('bottom');
    expect(chooseTooltipSide({ top: 700, bottom: 780 }, 200, 900, 'bottom')).toBe('top');
  });

  it('takes the side with more room when neither fits', () => {
    expect(chooseTooltipSide({ top: 100, bottom: 180 }, 500, 600, 'top')).toBe('bottom');
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ResultInsights, { MeaningfulDifferenceIndicator } from './ResultInsights';

describe('ResultInsights', () => {
  it('starts closed and reveals the analysis on demand', () => {
    render(<ResultInsights dps={1000} dpsError={100} iterations={10_000} />);

    const toggle = screen.getByRole('button', { name: /How much DPS varies/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('img', { name: /Estimated DPS distribution/i })
    ).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('img', { name: /Estimated DPS distribution/i })).toBeInTheDocument();
  });

  it('says whether a clear difference is a gain or a loss', () => {
    const { rerender } = render(<MeaningfulDifferenceIndicator delta={500} dpsError={100} />);
    expect(screen.getByText('Clear gain')).toBeInTheDocument();

    rerender(<MeaningfulDifferenceIndicator delta={-500} dpsError={100} />);
    const loss = screen.getByText('Clear loss');
    expect(loss.closest('[aria-label]')).toHaveClass('text-red-400');
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SkippedItemsWarning from './SkippedItemsWarning';

vi.mock('../lib/useItemInfo', () => ({
  useItemInfo: () => ({ 1: { name: 'Known Helm' } }),
}));

describe('SkippedItemsWarning', () => {
  it('shows nothing for results without skipped items', () => {
    const { container } = render(<SkippedItemsWarning />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names equipped and compared items separately', () => {
    render(
      <SkippedItemsWarning
        items={[
          { item_id: 1, equipped: true },
          { item_id: 2, equipped: false },
        ]}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent("SimC doesn't know 2 items");
    expect(screen.getByText(/From your current gear: Known Helm\./)).toBeInTheDocument();
    expect(screen.getByText(/From the compared items: item 2\./)).toBeInTheDocument();
  });

  it('shortens a long list', () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ item_id: i + 10, equipped: false }));
    render(<SkippedItemsWarning items={items} />);
    expect(screen.getByText(/item 14 and 3 more\./)).toBeInTheDocument();
  });
});

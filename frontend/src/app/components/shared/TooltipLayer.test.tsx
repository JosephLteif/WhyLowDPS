import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TooltipLayer from './TooltipLayer';

describe('TooltipLayer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const hover = (element: Element) => {
    fireEvent.pointerOver(element, { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(300));
  };

  it('shows a title in its own bubble and gives it back afterwards', () => {
    render(
      <>
        <TooltipLayer />
        <button title="Equipped">
          <svg data-testid="icon" />
        </button>
        <p>Elsewhere</p>
      </>
    );
    const button = screen.getByRole('button', { name: 'Equipped' });
    hover(screen.getByTestId('icon'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Equipped');
    // The browser would draw a second tooltip next to ours.
    expect(button).toHaveAttribute('title', '');
    expect(button).toHaveAccessibleName('Equipped');

    hover(screen.getByText('Elsewhere'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(button).toHaveAttribute('title', 'Equipped');
    expect(button).not.toHaveAttribute('aria-label');
  });

  it('follows a title that changes, and closes when it goes away', async () => {
    const page = (title?: string) => (
      <>
        <TooltipLayer />
        <button title={title}>Item</button>
      </>
    );
    const { rerender } = render(page('Equipped'));
    hover(screen.getByRole('button'));
    await act(async () => rerender(page('Left out')));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Left out');
    await act(async () => rerender(page()));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(screen.getByRole('button')).not.toHaveAttribute('title');
  });

  it('says nothing when the title only repeats the visible text, and closes on Escape', () => {
    render(
      <>
        <TooltipLayer />
        <span title="Flawless Garnet">Flawless Garnet</span>
        <button title="Item actions" aria-label="Item actions: Robe" />
      </>
    );
    hover(screen.getByText('Flawless Garnet'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    hover(screen.getByRole('button'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Item actions');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

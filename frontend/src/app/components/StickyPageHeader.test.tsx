import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StickyPageHeader from './StickyPageHeader';

afterEach(() => vi.restoreAllMocks());

describe('StickyPageHeader', () => {
  it('knows when it is stuck, also after a jump past the screen', () => {
    let top = 900;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top }) as DOMRect
    );
    render(<StickyPageHeader flat>Bar</StickyPageHeader>);
    const bar = screen.getByText('Bar');
    const scrollTo = (next: number) => {
      top = next;
      fireEvent.scroll(document.body);
    };

    expect(bar).toHaveAttribute('data-stuck', 'false');
    scrollTo(-300);
    expect(bar).toHaveAttribute('data-stuck', 'true');
    scrollTo(200);
    expect(bar).toHaveAttribute('data-stuck', 'false');
  });
});

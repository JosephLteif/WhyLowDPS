import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NotificationDockItem,
  NotificationDockProvider,
  registerBottomBar,
} from './NotificationDock';

function place(rects: Record<string, Partial<DOMRect>>) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rect = rects[this.getAttribute('data-testid') ?? 'dock'] ?? {};
    return { left: 0, right: 0, top: 0, bottom: 0, height: 0, ...rect } as DOMRect;
  });
}

const dock = { left: 600, right: 980 };
const dockElement = () => screen.getByText('Sim running').closest<HTMLElement>('.fixed');

function show(...bars: string[]) {
  return render(
    <NotificationDockProvider>
      {bars.map((bar) => (
        <div key={bar} data-testid={bar} ref={registerBottomBar} />
      ))}
      <NotificationDockItem kind="activity">Sim running</NotificationDockItem>
      <NotificationDockItem>Saved</NotificationDockItem>
    </NotificationDockProvider>
  );
}

describe('NotificationDock', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.innerHeight = 800;
  });

  it('stacks every notification in one place, with short messages on top', () => {
    show();
    const saved = screen.getByText('Saved');
    const running = screen.getByText('Sim running');
    expect(saved.parentElement).toBe(running.parentElement);
    expect(Number(saved.style.order)).toBeLessThan(Number(running.style.order));
  });

  it('moves above a bar under it, and back down when the bar goes away', async () => {
    place({ dock, run: { left: 100, right: 990, top: 740, bottom: 784, height: 44 } });
    const { rerender } = show('run');
    await waitFor(() => expect(dockElement()?.style.bottom).toContain('calc(60px'));

    rerender(
      <NotificationDockProvider>
        <NotificationDockItem kind="activity">Sim running</NotificationDockItem>
      </NotificationDockProvider>
    );
    await waitFor(() => expect(dockElement()?.style.bottom).toContain('calc(0px'));
  });

  it('stays down for bars beside it or further up the page', async () => {
    place({
      dock,
      beside: { left: 0, right: 500, top: 740, bottom: 784, height: 44 },
      higher: { left: 100, right: 990, top: 300, bottom: 344, height: 44 },
    });
    show('beside', 'higher');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(dockElement()?.style.bottom).toContain('calc(0px');
  });
});

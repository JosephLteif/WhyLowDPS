// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getGameContext = vi.fn();
vi.mock('./api', () => ({ getGameContext: () => getGameContext() }));

const context = (label: string) => ({ rules: { item_boosts: [{ label }] } });

async function renderBoosts() {
  const { useItemBoosts } = await import('./useGameContext');
  function Probe() {
    return (
      <p>
        {useItemBoosts()
          .map((boost) => boost.label)
          .join() || 'none'}
      </p>
    );
  }
  return render(<Probe />);
}

const syncReady = () =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent('whylowdps-cache-refresh-status', { detail: { status: 'ready' } })
    );
  });

describe('useGameContext', () => {
  beforeEach(() => {
    vi.resetModules();
    getGameContext.mockReset();
  });
  afterEach(cleanup);

  it('tries again after a failed request', async () => {
    getGameContext.mockRejectedValueOnce(new Error('offline'));
    getGameContext.mockResolvedValue(context('Venomforged'));
    const first = await renderBoosts();
    await waitFor(() => expect(getGameContext).toHaveBeenCalledTimes(1));
    first.unmount();
    await renderBoosts();
    await screen.findByText('Venomforged');
  });

  it('reads the season rules again when a data sync finishes', async () => {
    getGameContext.mockResolvedValueOnce(context('Venomforged'));
    getGameContext.mockResolvedValue(context('Voidforged'));
    await renderBoosts();
    await screen.findByText('Venomforged');
    syncReady();
    await screen.findByText('Voidforged');
  });
});

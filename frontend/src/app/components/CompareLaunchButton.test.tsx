import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CompareLaunchButton from './CompareLaunchButton';
import { formatSimTime, limitResetDate, SIMC_CHECK_MS } from '../lib/modal-estimate';

const mocks = vi.hoisted(() => ({ fetchJson: vi.fn(), scenarios: [] as object[] }));
vi.mock('../lib/api', () => ({ API_URL: '', fetchJson: mocks.fetchJson }));
vi.mock('./SimContext', () => ({
  useSimContext: () => ({
    scenarios: mocks.scenarios,
    fightStyle: 'Patchwerk',
    targetCount: 2,
    fightLength: 300,
    threads: 0,
  }),
}));

const modal = (changes = {}) => ({
  standard: { seconds: 240, usd: 0.23, fits: true },
  fast: { seconds: 130, usd: 0.35, fits: true },
  both: {
    standard: { seconds: 190, usd: 0.17, fits: true },
    fast: { seconds: 60, usd: 0.34, fits: true },
  },
  simc: { state: 'ready', pc: '75d9aed', usable: true, error: null },
  spent_usd: 0.5,
  monthly_cap_usd: 30,
  ...changes,
});

const estimateOf = (changes = {}) => ({
  this_pc: true,
  pc_seconds: 780,
  modal: modal(),
  ...changes,
});

const show = (estimate: unknown) => {
  mocks.fetchJson.mockImplementation(async (url: string) => {
    if (url === '/health') return { threads: 16 };
    if (estimate instanceof Error) throw estimate;
    return estimate;
  });
  const onSubmit = vi.fn();
  render(
    <CompareLaunchButton onSubmit={onSubmit} disabled={false} submitting={false} setups={234}>
      Find Upgrades
    </CompareLaunchButton>
  );
  return onSubmit;
};

const launch = () => fireEvent.click(screen.getByRole('button', { name: 'Find Upgrades' }));
const openMenu = (name: RegExp) =>
  screen.findByRole('button', { name }).then((button) => fireEvent.click(button));

describe('CompareLaunchButton', () => {
  beforeEach(() => {
    mocks.fetchJson.mockReset();
    mocks.scenarios = [];
  });
  afterEach(cleanup);

  it('runs on this PC unless the user picks Modal', async () => {
    const onSubmit = show(estimateOf());
    await openMenu(/Runs on This PC, 13 min/);
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({ threadsOverride: undefined });

    await openMenu(/Runs on This PC/);
    fireEvent.click(screen.getByRole('radio', { name: /Modal/ }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Runs on Modal, 4 min, \$0\.23/ })).toBeVisible();
    expect(screen.getByRole('option', { name: 'Standard, 64 cores' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Fast, 256 cores' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Speed'), { target: { value: 'fast' } });
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({
      payload: { execution_mode: 'modal', modal_speed: 'fast' },
    });
  });

  it('runs on both with the chosen part of the processor', async () => {
    const onSubmit = show(estimateOf());
    await openMenu(/Runs on This PC, 13 min/);
    fireEvent.click(screen.getByRole('radio', { name: /Both/ }));
    expect(screen.getByRole('button', { name: /Runs on Both, 3 min, \$0\.17/ })).toBeVisible();
    fireEvent.change(await screen.findByLabelText('Processor use'), {
      target: { value: 'Maximum' },
    });
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({
      threadsOverride: 14,
      payload: { execution_mode: 'both', modal_speed: 'standard' },
    });

    await openMenu(/Runs on Both/);
    fireEvent.change(screen.getByLabelText('Modal speed'), { target: { value: 'fast' } });
    expect(screen.getByRole('button', { name: /Runs on Both, 1 min, \$0\.34/ })).toBeVisible();
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({
      threadsOverride: 14,
      payload: { execution_mode: 'both', modal_speed: 'fast' },
    });
  });

  it.each([
    ['updating', 'Updating SimC'],
    ['failed', 'SimC is out of date'],
    ['limit', 'SimC is out of date'],
  ])('does not share a sim while SimC on Modal is %s', async (state, label) => {
    const simc = { state, pc: '75d9aed', usable: true, error: null };
    show(estimateOf({ modal: modal({ simc }) }));
    await openMenu(/Runs on This PC, 13 min/);
    expect(screen.getByRole('radio', { name: new RegExp(`Both ?${label}`) })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Modal/ })).toBeEnabled();
  });

  it('offers Modal once its first SimC version is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const simc = { state: 'updating', pc: '75d9aed', usable: false, error: null };
      show(estimateOf({ modal: modal({ simc }) }));
      await openMenu(/Runs on This PC, 13 min/);
      expect(screen.getByRole('radio', { name: /Modal ?Updating SimC/ })).toBeDisabled();
      mocks.fetchJson.mockResolvedValue(estimateOf());
      await act(() => vi.advanceTimersByTimeAsync(SIMC_CHECK_MS));
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(screen.getByRole('radio', { name: /Modal/ })).toBeEnabled();
      expect(screen.getByRole('radio', { name: /Both/ })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the chosen part of the processor, for the estimate too', async () => {
    const onSubmit = show(estimateOf());
    await openMenu(/Runs on This PC/);
    fireEvent.change(await screen.findByLabelText('Processor use'), {
      target: { value: 'Maximum' },
    });
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({ threadsOverride: 14 });
    await waitFor(() =>
      expect(JSON.parse(mocks.fetchJson.mock.lastCall![1].body).runs[0].threads).toBe(14)
    );
  });

  it('estimates every fight that the button starts', async () => {
    const body = () => JSON.parse(mocks.fetchJson.mock.lastCall![1].body);
    show(estimateOf());
    await openMenu(/Runs on This PC, 13 min/);
    expect(body().setups).toBe(234);
    expect(body().runs).toMatchObject([{ iterations: 10000, desired_targets: 2, max_time: 300 }]);
    cleanup();
    mocks.scenarios = [60, 120].map((fightLength) => ({
      fightStyle: 'Patchwerk',
      targetCount: 1,
      fightLength,
    }));
    show(estimateOf());
    await openMenu(/Runs on This PC, 13 min/);
    expect(body().runs.map((run: { max_time: number }) => run.max_time)).toEqual([60, 120]);
  });

  it('does not start a sim when Enter is pressed on a choice', async () => {
    show(estimateOf());
    await openMenu(/Runs on This PC, 13 min/);
    const pressed = fireEvent.keyDown(screen.getByRole('radio', { name: /Modal/ }), {
      key: 'Enter',
    });
    expect(pressed).toBe(false);
  });

  it.each([
    [30, 'Limit reached'],
    [29.9, 'Not enough left'],
  ])('does not offer Modal when a sim no longer fits ($%d spent)', async (spent, label) => {
    const none = { seconds: 240, usd: 0.23, fits: false };
    show(estimateOf({ modal: modal({ standard: none, fast: none, spent_usd: spent }) }));
    await openMenu(/Runs on This PC, 13 min/);
    expect(screen.getByRole('radio', { name: new RegExp(`Modal ?${label}`) })).toBeDisabled();
    expect(screen.getByText(/The limit starts over on/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change limit' })).toBeInTheDocument();
  });

  it('points to the settings before an account is connected, but not on other devices', async () => {
    show(estimateOf({ modal: null }));
    await openMenu(/Runs on This PC, 13 min/);
    expect(screen.getByRole('link', { name: 'Connect Modal' })).toBeInTheDocument();
    cleanup();
    show(estimateOf({ modal: null, this_pc: false }));
    await openMenu(/Runs on This PC, 13 min/);
    expect(screen.queryByText(/Modal/)).not.toBeInTheDocument();
  });

  it('still starts sims when there is no estimate', async () => {
    const onSubmit = show(new Error('offline'));
    await openMenu(/Runs on This PC/);
    launch();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('estimate texts', () => {
  it('formats times and the day the limit starts over', () => {
    expect([10, 780, 3600, 5400].map(formatSimTime)).toEqual([
      '1 min',
      '13 min',
      '1 h',
      '1 h 30 min',
    ]);
    expect(limitResetDate(new Date('2027-12-31T23:00:00Z'))).toBe('January 1');
  });
});

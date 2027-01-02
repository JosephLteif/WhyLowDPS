import type { FormEvent } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CompareLaunchButton from './CompareLaunchButton';
import {
  classAndSpecLines,
  formatSimTime,
  formatTimeRange,
  formatUsdRange,
  limitResetDate,
  SIMC_CHECK_MS,
} from '../lib/modal-estimate';

const mocks = vi.hoisted(() => ({ fetchJson: vi.fn(), scenarios: [] as object[] }));
vi.mock('../lib/api', () => ({ API_URL: '', fetchJson: mocks.fetchJson }));
vi.mock('./SimContext', () => ({
  useSimContext: () => ({
    scenarios: mocks.scenarios,
    fightStyle: 'Patchwerk',
    targetCount: 2,
    fightLength: 300,
    threads: 0,
    simcInput: 'monk="A"\nlevel=90\nspec=windwalker\nhead=,id=1',
  }),
}));

/** A range of 20% to both sides. */
const forecast = (seconds: number, usd: number, fits = true) => ({
  seconds,
  seconds_range: [seconds * 0.8, seconds * 1.2],
  usd,
  usd_range: [usd * 0.8, usd * 1.2],
  fits,
});

const modal = (changes = {}) => ({
  standard: forecast(240, 0.23),
  fast: forecast(130, 0.35),
  both: {
    standard: forecast(190, 0.17),
    fast: forecast(60, 0.34),
  },
  simc: { state: 'ready', pc: '75d9aed', usable: true, error: null },
  spent_usd: 0.5,
  monthly_cap_usd: 30,
  ...changes,
});

const estimateOf = (changes = {}) => ({
  this_pc: true,
  pc: { seconds: 780, seconds_range: [700, 860] },
  offer: null,
  modal: modal(),
  ...changes,
});

const show = (estimate: unknown, quickTests?: number) => {
  mocks.fetchJson.mockImplementation(async (url: string) => {
    if (url === '/health') return { threads: 16 };
    if (estimate instanceof Error) throw estimate;
    return estimate;
  });
  const onSubmit = vi.fn();
  render(
    <CompareLaunchButton
      onSubmit={onSubmit}
      disabled={false}
      submitting={false}
      setups={234}
      quickTests={quickTests}
    >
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
    await openMenu(/Runs on This PC, 12–14 min/);
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({ threadsOverride: undefined });

    await openMenu(/Runs on This PC/);
    fireEvent.click(screen.getByRole('radio', { name: /Modal/ }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: /Runs on Modal, 3–5 min, \$0\.18–0\.28/ })
    ).toBeVisible();
    expect(screen.getByRole('option', { name: 'Standard, 64 cores' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Fast, 256 cores' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Speed'), { target: { value: 'fast' } });
    launch();
    expect(onSubmit).toHaveBeenLastCalledWith({
      payload: { execution_mode: 'modal', modal_speed: 'fast' },
    });
  });

  it('says that this PC tests the trinkets before Modal', async () => {
    show(estimateOf(), 40);
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(screen.queryByText(/tests the 40 trinkets/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Modal/ }));
    expect(screen.getByText(/This PC tests the 40 trinkets first, which is free/)).toBeVisible();
    const [, request] = mocks.fetchJson.mock.calls.find(([url]) => url.endsWith('/estimate'))!;
    expect(JSON.parse(request.body)).toMatchObject({ setups: 234, quick_tests: 40 });
  });

  it('runs on both with the chosen part of the processor', async () => {
    const onSubmit = show(estimateOf());
    await openMenu(/Runs on This PC, 12–14 min/);
    fireEvent.click(screen.getByRole('radio', { name: /Both/ }));
    expect(
      screen.getByRole('button', { name: /Runs on Both, 3–4 min, \$0\.14–0\.20/ })
    ).toBeVisible();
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
    expect(
      screen.getByRole('button', { name: /Runs on Both, 1 min, \$0\.27–0\.41/ })
    ).toBeVisible();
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
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(screen.getByRole('radio', { name: new RegExp(`Both ?${label}`) })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Modal/ })).toBeEnabled();
  });

  it('offers Modal once its first SimC version is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const simc = { state: 'updating', pc: '75d9aed', usable: false, error: null };
      show(estimateOf({ modal: modal({ simc }) }));
      await openMenu(/Runs on This PC, 12–14 min/);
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
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(body().setups).toBe(234);
    expect(body().runs).toMatchObject([
      { fight_style: 'Patchwerk', iterations: 10000, desired_targets: 2, max_time: 300 },
    ]);
    expect(body().character).toBe('monk="A"\nspec=windwalker');
    cleanup();
    mocks.scenarios = [60, 120].map((fightLength) => ({
      fightStyle: 'Patchwerk',
      targetCount: 1,
      fightLength,
    }));
    show(estimateOf());
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(body().runs.map((run: { max_time: number }) => run.max_time)).toEqual([60, 120]);
  });

  it('shows one number on the button while the range is too wide to help', async () => {
    show(estimateOf());
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(screen.queryByText(/first guess/)).not.toBeInTheDocument();
    cleanup();
    const standard = {
      ...forecast(240, 0.23),
      seconds_range: [110, 500],
      usd_range: [0.1, 0.5],
    };
    show(
      estimateOf({
        pc: { seconds: 560, seconds_range: [240, 1380] },
        modal: modal({ standard }),
      })
    );
    await openMenu(/Runs on This PC, about 9 min\. Change/);
    expect(screen.getByRole('radio', { name: /This PC ?4–23 min, free/ })).toBeChecked();
    expect(screen.getByText(/first guess.* on this PC/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Modal ?2–8 min, \$0\.10–0\.50/ }));
    expect(
      screen.getByRole('button', { name: /Runs on Modal, about 4 min, about \$0\.23/ })
    ).toBeVisible();
    expect(screen.getByText(/first guess.* on Modal/)).toBeInTheDocument();
  });

  it('does not start a sim when Enter is pressed on a choice', async () => {
    show(estimateOf());
    await openMenu(/Runs on This PC, 12–14 min/);
    const pressed = fireEvent.keyDown(screen.getByRole('radio', { name: /Modal/ }), {
      key: 'Enter',
    });
    expect(pressed).toBe(false);
  });

  it.each([
    [30, 'Limit reached'],
    [29.9, 'Not enough left'],
  ])('does not offer Modal when a sim no longer fits ($%d spent)', async (spent, label) => {
    const none = forecast(240, 0.23, false);
    show(estimateOf({ modal: modal({ standard: none, fast: none, spent_usd: spent }) }));
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(screen.getByRole('radio', { name: new RegExp(`Modal ?${label}`) })).toBeDisabled();
    expect(screen.getByText(/The limit starts over on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change limit' })).toBeInTheDocument();
  });

  describe('the other windows over the page', () => {
    const open = async (link: string, simc: object, answers: Record<string, object>) => {
      const none = forecast(240, 0.23, false);
      let estimate = estimateOf({
        modal: modal({ standard: none, fast: none, spent_usd: 30 }),
      });
      if (link === 'See why') estimate = estimateOf({ modal: modal({ simc }) });
      let status: object = {
        available: true,
        problems: [],
        monthly_cap_usd: 30,
        spent_usd: 30,
        simc,
      };
      mocks.fetchJson.mockImplementation(async (url: string) => {
        if (url === '/health') return { threads: 16 };
        if (url === '/api/modal') return status;
        if (answers[url]) {
          status = { ...status, ...answers[url] };
          estimate = estimateOf();
          return status;
        }
        return estimate;
      });
      const onPageSubmit = vi.fn((event: FormEvent) => event.preventDefault());
      render(
        <form onSubmit={onPageSubmit}>
          <CompareLaunchButton onSubmit={vi.fn()} disabled={false} submitting={false} setups={234}>
            Find Upgrades
          </CompareLaunchButton>
        </form>
      );
      await openMenu(/Runs on This PC, 12–14 min/);
      fireEvent.click(screen.getByRole('button', { name: link }));
      return onPageSubmit;
    };
    const ready = { state: 'ready', pc: '75d9aed', usable: true, error: null };

    it('raises the limit without starting the sim of the page', async () => {
      const onPageSubmit = await open('Change limit', ready, {
        '/api/modal/limit': { monthly_cap_usd: 40 },
      });
      fireEvent.change(await screen.findByLabelText('Monthly limit in dollars'), {
        target: { value: '40' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));
      expect(await screen.findByText('$10.00 left')).toBeInTheDocument();
      expect(onPageSubmit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Back to your sim' }));
      await openMenu(/^Runs on This PC/);
      await waitFor(() => expect(screen.getByRole('radio', { name: /^Modal/ })).toBeEnabled());
    });

    it('says why SimC is missing on Modal, and can try again', async () => {
      const failed = { ...ready, state: 'failed', error: 'no such commit' };
      await open('See why', failed, { '/api/modal/test': { simc: ready } });
      expect(await screen.findByText(/no such commit/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText(/same SimC version as this PC/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });

    it('shows the limit too when it is why SimC is missing', async () => {
      await open('See why', { ...ready, state: 'limit' }, {});
      expect(await screen.findByText(/leaves no room/)).toBeInTheDocument();
      expect(screen.getByLabelText('Monthly limit in dollars')).toBeInTheDocument();
    });
  });

  describe('connecting from the menu', () => {
    const setup = { state: 'running', step: 'tools', detail: null, sign_in_url: null };
    const account = (changes = {}) => ({
      available: true,
      path: null,
      file_exists: false,
      problems: ['The address is missing.'],
      monthly_cap_usd: 30,
      spent_usd: 0,
      simc: null,
      ...changes,
    });
    let status: object;
    const open = async () => {
      let estimate = estimateOf({ modal: null, offer: forecast(240, 0.23) });
      status = account();
      const onSubmit = show(null);
      mocks.fetchJson.mockImplementation(async (url: string) => {
        if (url === '/health') return { threads: 16 };
        if (url === '/api/modal') return status;
        if (url === '/api/modal/setup') return (status = account({ setup }));
        return estimate;
      });
      await openMenu(/Runs on This PC, 12–14 min/);
      expect(mocks.fetchJson).not.toHaveBeenCalledWith('/api/modal');
      fireEvent.click(screen.getByRole('button', { name: 'Connect Modal' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Modal' }));
      await screen.findByText(/You can close this window, it continues/);
      const finish = () => {
        estimate = estimateOf();
        status = account({
          problems: [],
          simc: { state: 'ready', pc: '75d9aed', usable: true, error: null },
          setup: { ...setup, state: 'done', step: 'check' },
        });
      };
      return { finish, onSubmit };
    };

    it('stays on the page, and offers Modal in the menu when it is done', async () => {
      const { finish, onSubmit } = await open();
      finish();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Back to your sim' }, { timeout: 3000 })
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const toggle = screen.getByRole('button', { name: /^Runs on This PC/ });
      expect(toggle).toHaveFocus();
      fireEvent.click(toggle);
      expect(await screen.findByRole('radio', { name: /^Modal/ })).not.toBeChecked();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('goes on after the window is closed', async () => {
      const { finish } = await open();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await openMenu(/^Runs on This PC/);
      expect(screen.getByRole('button', { name: 'Connecting… Modal' })).toBeInTheDocument();
      finish();
      expect(
        await screen.findByRole('radio', { name: /^Modal/ }, { timeout: 3000 })
      ).toBeInTheDocument();
    });
  });

  it('shows what Modal would bring before it is connected, but not on other devices', async () => {
    show(estimateOf({ modal: null, offer: forecast(240, 0.23) }));
    await openMenu(/Runs on This PC, 12–14 min/);
    expect(screen.getByText('3–5 min')).toBeInTheDocument();
    expect(screen.getByText(/\$30 a month, and this sim would use about \$0\.23/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Connect Modal' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    cleanup();
    show(estimateOf({ modal: null, this_pc: false }));
    await openMenu(/Runs on This PC, 12–14 min/);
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
  it('formats ranges', () => {
    const times: [number, number][] = [
      [20, 70],
      [110, 250],
      [3000, 4200],
    ];
    expect(times.map(formatTimeRange)).toEqual(['1 min', '2–4 min', '50 min–1 h 10 min']);
    const costs: [number, number][] = [
      [0.121, 0.25],
      [0.121, 0.123],
      [0.004, 0.02],
      [0.001, 0.002],
    ];
    expect(costs.map(formatUsdRange)).toEqual([
      '$0.12–0.25',
      '$0.12',
      'up to $0.02',
      'under $0.01',
    ]);
  });

  it('finds the class and spec in an export', () => {
    expect(classAndSpecLines('# A\ndeath_knight="A"\nlevel=90\nspec=frost\nhead=,id=1\n')).toBe(
      'death_knight="A"\nspec=frost'
    );
    expect(classAndSpecLines('')).toBe('');
  });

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

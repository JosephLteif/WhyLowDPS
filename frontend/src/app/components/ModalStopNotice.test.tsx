import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ModalStopNotice, { type ModalStop } from './ModalStopNotice';

const mocks = vi.hoisted(() => ({ fetchJson: vi.fn() }));
vi.mock('../lib/api', () => ({ API_URL: '', fetchJson: mocks.fetchJson }));

const show = (reason: ModalStop['reason']) => {
  const onRerun = vi.fn();
  render(
    <ModalStopNotice
      stop={{ reason, message: 'Stopped this sim at about $0.14.' }}
      onRerun={onRerun}
      rerunning={false}
      error=""
    />
  );
  return onRerun;
};

describe('ModalStopNotice', () => {
  beforeEach(() => {
    mocks.fetchJson.mockReset();
  });
  afterEach(cleanup);

  it('can run the sim on this PC', () => {
    const onRerun = show('limit');
    fireEvent.click(screen.getByRole('button', { name: 'Run on this PC' }));
    expect(onRerun).toHaveBeenCalledWith({ runOn: 'pc' });
  });

  it('continues only after the new limit is saved', async () => {
    mocks.fetchJson.mockResolvedValueOnce({ monthly_cap_usd: 30 });
    const onRerun = show('limit');
    fireEvent.click(screen.getByRole('button', { name: 'Raise limit and continue' }));
    const field = await screen.findByLabelText('New monthly limit in dollars');
    expect(field).toHaveValue(35);

    mocks.fetchJson.mockRejectedValueOnce(new Error('Could not save'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    expect(onRerun).not.toHaveBeenCalled();

    mocks.fetchJson.mockResolvedValueOnce({});
    fireEvent.change(field, { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onRerun).toHaveBeenCalledWith({ resume: true }));
    expect(JSON.parse(mocks.fetchJson.mock.lastCall![1].body)).toEqual({ monthly_cap_usd: 40 });
  });

  it('says when the limit is the one on Modal', () => {
    const onRerun = show('account_limit');
    expect(screen.getByText(/not the one in WhyLowDps/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Raise limit/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again on Modal' }));
    expect(onRerun).toHaveBeenCalledWith({ resume: true });
  });
});

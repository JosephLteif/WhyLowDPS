import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ModalSettingsSection from './ModalSettingsSection';

const mocks = vi.hoisted(() => ({ fetchJson: vi.fn() }));
vi.mock('../../lib/api', () => ({ API_URL: '', fetchJson: mocks.fetchJson }));

const status = (changes = {}) => ({
  available: true,
  path: '/home/me/.whylowdps-modal.env',
  file_exists: true,
  problems: [] as string[],
  monthly_cap_usd: 30,
  spent_usd: 0.45,
  ...changes,
});

const answer = (answers: Record<string, unknown>) =>
  mocks.fetchJson.mockImplementation(async (url: string) => {
    const value = answers[url];
    if (value instanceof Error) throw value;
    return value;
  });

describe('ModalSettingsSection', () => {
  beforeEach(() => {
    mocks.fetchJson.mockReset();
  });
  afterEach(cleanup);

  it('creates the file on Connect, then shows what is still missing', async () => {
    answer({
      '/api/modal': status({ file_exists: false, problems: ['The token ID is missing.'] }),
      '/api/modal/connect': status({ problems: ['The token ID is missing.'], opened: true }),
    });
    render(<ModalSettingsSection />);
    const connect = await screen.findByRole('button', { name: 'Connect Modal' });
    expect(screen.queryByText('The token ID is missing.')).not.toBeInTheDocument();
    await waitFor(() => expect(connect).toBeEnabled());
    fireEvent.click(connect);
    expect(await screen.findByText('The token ID is missing.')).toBeInTheDocument();
    expect(screen.getByText('/home/me/.whylowdps-modal.env')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled();
  });

  it('notices the saved file when the window gets focus again', async () => {
    answer({ '/api/modal': status({ problems: ['The token secret is missing.'] }) });
    render(<ModalSettingsSection />);
    await screen.findByText('The token secret is missing.');
    answer({ '/api/modal': status() });
    fireEvent.focus(window);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Test connection' })).toBeEnabled()
    );
  });

  it('shows why Modal refused the token', async () => {
    answer({
      '/api/modal': status(),
      '/api/modal/test': new Error('The Modal token was refused'),
    });
    render(<ModalSettingsSection />);
    const test = await screen.findByRole('button', { name: 'Test connection' });
    await waitFor(() => expect(test).toBeEnabled());
    fireEvent.click(test);
    expect(await screen.findByRole('alert')).toHaveTextContent('The Modal token was refused');
  });

  it.each([
    ['ready', /same SimC version as this PC \(75d9aed\)/, false],
    ['updating', /is getting the SimC version/, false],
    ['limit', /leaves no room/, true],
    ['failed', /could not get .* no such commit/, true],
  ])('says where SimC on Modal stands (%s)', async (state, text, older) => {
    const error = state === 'failed' ? 'no such commit' : null;
    answer({ '/api/modal': status({ simc: { state, pc: '75d9aed', usable: true, error } }) });
    render(<ModalSettingsSection />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(Boolean(screen.queryByText(/still works with its older version/))).toBe(older);
  });

  it('saves a new limit and shows when a full one starts over', async () => {
    answer({
      '/api/modal': status({ spent_usd: 30 }),
      '/api/modal/limit': status({ spent_usd: 30, monthly_cap_usd: 40 }),
    });
    render(<ModalSettingsSection />);
    expect(await screen.findByText(/Limit reached\. It starts over on/)).toBeInTheDocument();
    const field = screen.getByLabelText('Monthly limit in dollars');
    fireEvent.change(field, { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));
    expect(screen.getByRole('alert')).toHaveTextContent('0 or more');

    fireEvent.change(field, { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));
    expect(await screen.findByText('$10.00 left')).toBeInTheDocument();
    expect(JSON.parse(mocks.fetchJson.mock.lastCall![1].body)).toEqual({ monthly_cap_usd: 40 });
  });

  it('offers nothing on other devices', async () => {
    answer({ '/api/modal': { available: false } });
    render(<ModalSettingsSection />);
    expect(await screen.findByText(/only be set up on the PC/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

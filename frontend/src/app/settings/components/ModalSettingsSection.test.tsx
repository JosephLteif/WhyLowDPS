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

  const notConnected = { file_exists: false, problems: ['The address is missing.'] };
  const setup = (changes = {}) => ({
    state: 'running',
    step: 'tools',
    detail: null,
    sign_in_url: null,
    sign_in_code: null,
    error: null,
    ...changes,
  });

  it('explains every step and the cost before connecting, then follows the setup', async () => {
    answer({
      '/api/modal': status(notConnected),
      '/api/modal/setup': status({ ...notConnected, setup: setup({ detail: 'Getting Python' }) }),
    });
    render(<ModalSettingsSection />);
    const connect = await screen.findByRole('button', { name: 'Connect Modal' });
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText(/never sees your password or card/)).toBeInTheDocument();
    expect(screen.getByText(/stops using Modal at \$30\.00 a month/)).toBeInTheDocument();

    fireEvent.click(connect);
    expect(await screen.findByText('Getting Python…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect Modal' })).not.toBeInTheDocument();

    answer({
      '/api/modal': status({
        ...notConnected,
        setup: setup({
          step: 'sign_in',
          sign_in_url: 'https://modal.com/token-flow/x',
          sign_in_code: 'AB-12',
        }),
      }),
    });
    const link = await screen.findByRole('link', { name: /sign-in page/ }, { timeout: 3000 });
    expect(link).toHaveAttribute('href', 'https://modal.com/token-flow/x');
    expect(screen.getByText('AB-12')).toBeInTheDocument();
    expect(screen.getByText('Get the setup tools').textContent).toContain('(Done)');

    answer({ '/api/modal': status({ setup: setup({ state: 'done', step: 'check' }) }) });
    expect(
      await screen.findByText(/account is connected/, undefined, { timeout: 3000 })
    ).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('shows which step failed and why, and can try again', async () => {
    answer({
      '/api/modal': status({
        ...notConnected,
        setup: setup({ state: 'failed', step: 'worker', error: 'Modal needs a card.' }),
      }),
      '/api/modal/setup': status({ ...notConnected, setup: setup() }),
      '/api/modal/setup/cancel': status(notConnected),
    });
    render(<ModalSettingsSection />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Modal needs a card.');
    expect(screen.getByText('Add WhyLowDps to your Modal account').textContent).toContain(
      '(Failed)'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Connect Modal' })).toBeInTheDocument();
  });

  it('lets a connected account close a failed setup', async () => {
    answer({
      '/api/modal': status({
        setup: setup({ state: 'failed', step: 'sign_in', error: 'Nobody.' }),
      }),
      '/api/modal/setup/cancel': status(),
    });
    render(<ModalSettingsSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('button', { name: 'Test connection' })).toBeEnabled();
    expect(screen.queryByText('Nobody.')).not.toBeInTheDocument();
  });

  it('can still be set up by hand, and shows what is missing in the file', async () => {
    answer({
      '/api/modal': status({ file_exists: false, problems: ['The token ID is missing.'] }),
      '/api/modal/connect': status({ problems: ['The token ID is missing.'], opened: true }),
    });
    render(<ModalSettingsSection />);
    fireEvent.click(await screen.findByText('Set it up by hand instead'));
    expect(screen.queryByText('The token ID is missing.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Create connection file'));
    expect(await screen.findByText('The token ID is missing.')).toBeInTheDocument();
    expect(screen.getByText('/home/me/.whylowdps-modal.env')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Test connection' })).not.toBeInTheDocument();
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

  it('shows a connected account how to reconnect, without opening anything first', async () => {
    answer({
      '/api/modal': status(),
      '/api/modal/setup': status({ setup: setup() }),
    });
    render(<ModalSettingsSection />);
    const again = await screen.findByRole('button', { name: 'Connect again' });
    expect(screen.getByText('/home/me/.whylowdps-modal.env')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Open file' })).toBeVisible();
    expect(screen.queryByText('Set it up by hand instead')).not.toBeInTheDocument();
    fireEvent.click(again);
    expect(await screen.findByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect again' })).not.toBeInTheDocument();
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

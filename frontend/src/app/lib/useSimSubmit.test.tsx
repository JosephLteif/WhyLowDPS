import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSimSubmit } from './useSimSubmit';

const { notifyMock, pushMock, simContextMock } = vi.hoisted(() => ({
  notifyMock: vi.fn(),
  pushMock: vi.fn(),
  simContextMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('../components/AuthContext', () => ({
  useAuth: () => ({ lightMode: true }),
}));

vi.mock('../components/shared/NotificationSystem', () => ({
  useNotifications: () => ({ notify: notifyMock }),
}));

vi.mock('../components/SimContext', () => ({
  useSimContext: simContextMock,
}));

const baseSimContext = {
  simcInput: 'mage="Alice"\nserver=Illidan\nregion=us\n',
  fightStyle: 'Patchwerk',
  threads: 1,
  simTimeoutSeconds: 7200,
  simIdleTimeoutSeconds: 600,
  selectedTalent: '',
  targetCount: 1,
  fightLength: 300,
  customApl: '',
  simcChannel: 'bundled',
  includeTimeline: false,
  externalBuffChaosBrand: false,
  externalBuffMysticTouch: false,
  externalBuffSkyfury: false,
  externalBuffPowerInfusion: false,
  externalBuffBlessingOfBronze: false,
  externalBuffAugmentation: false,
  raidBuffBloodlust: true,
  raidBuffArcaneIntellect: true,
  raidBuffPowerWordFortitude: true,
  raidBuffMarkOfTheWild: true,
  raidBuffBattleShout: true,
  raidBuffHuntersMark: true,
  raidBuffBleeding: true,
  consumableFlask: '',
  consumableFood: '',
  consumablePotion: '',
  consumableAugmentation: '',
  consumableTemporaryEnchant: '',
  simcHeader: '',
  simcBasePlayer: '',
  simcRaidActors: '',
  simcPostCombos: '',
  simcFooter: '',
  scenarios: [],
  addScenario: vi.fn(),
  removeScenario: vi.fn(),
  clearScenarios: vi.fn(),
};

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });

describe('useSimSubmit light mode', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    pushMock.mockClear();
    notifyMock.mockClear();
    simContextMock.mockReset();
    simContextMock.mockReturnValue(baseSimContext);
  });

  it('submits a sim without calling Battle.net or Blizzard character APIs in light mode', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sim') return Promise.resolve(jsonResponse({ id: 'sim-1' }));
      return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: 'mage="Alice"' }),
      })
    );

    await act(async () => {
      await result.current.submit();
    });

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/sim/sim-1'));
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toContain('/api/sim');
    expect(urls.some((url) => url.includes('/api/bnet/'))).toBe(false);
    expect(urls.some((url) => url.includes('/api/blizzard/'))).toBe(false);
  });

  it('marks empty consumable selections as intentional on every page', async () => {
    let submittedBody: Record<string, unknown> | undefined;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sim') {
        submittedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Promise.resolve(jsonResponse({ id: 'sim-none' }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: 'mage="Alice"' }),
      })
    );

    await act(async () => {
      await result.current.submit();
    });

    expect(submittedBody?.consumables_customized).toBe(true);
    expect(submittedBody?.consumable_flask).toBeUndefined();
    expect(submittedBody?.consumable_food).toBeUndefined();
  });

  it('leaves consumables to the matrix in a consumable matrix sim', async () => {
    simContextMock.mockReturnValue({ ...baseSimContext, consumableFlask: 'some_flask' });
    let submittedBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sim') submittedBody = JSON.parse(String(init?.body));
        return Promise.resolve(jsonResponse({ id: 'sim-matrix' }));
      })
    );

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({
          sim_type: 'consumable_matrix',
          consumable_matrix_flasks: ['flask_a'],
        }),
      })
    );

    await act(async () => {
      await result.current.submit();
    });

    expect(submittedBody?.consumable_matrix_flasks).toEqual(['flask_a']);
    expect(submittedBody).not.toHaveProperty('consumables_customized');
    expect(submittedBody).not.toHaveProperty('consumable_flask');
  });

  it('uses a one-time thread override without changing the saved default', async () => {
    let submittedBody: Record<string, unknown> | undefined;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sim') {
        submittedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Promise.resolve(jsonResponse({ id: 'sim-override' }));
      }
      return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: 'mage="Alice"' }),
      })
    );

    await act(async () => {
      await result.current.submit({ threadsOverride: 4 });
    });

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/sim/sim-override'));
    expect(submittedBody?.threads).toBe(4);
    expect(submittedBody?.sim_timeout_seconds).toBe(7200);
    expect(submittedBody?.sim_idle_timeout_seconds).toBe(600);
  });

  it.each([
    ['one_button', 'mage="Alice"\nspec=fire\n', 'one_button'],
    ['auto_pilot', 'mage="Alice"\nspec=fire\n', undefined],
    ['one_button', 'priest="Alice"\nspec=holy\n', undefined],
  ])('sends the rotation %s only when it is known and fits', async (rotation, input, expected) => {
    let submittedBody: Record<string, unknown> | undefined;
    simContextMock.mockReturnValue({ ...baseSimContext, simcInput: input, rotation });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sim') submittedBody = JSON.parse(String(init?.body));
        return Promise.resolve(jsonResponse({ id: 'sim-rotation' }));
      })
    );

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: input }),
      })
    );
    await act(async () => {
      await result.current.submit();
    });

    expect(submittedBody).toBeDefined();
    expect(submittedBody?.rotation).toBe(expected);
  });

  it('sends a rotation that was changed after the page opened', async () => {
    let submittedBody: Record<string, unknown> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sim') submittedBody = JSON.parse(String(init?.body));
        return Promise.resolve(jsonResponse({ id: 'sim-changed' }));
      })
    );
    const options = { endpoint: '/api/sim', buildPayload: () => ({ sim_type: 'quick' }) };
    const { result, rerender } = renderHook(() => useSimSubmit(options));

    simContextMock.mockReturnValue({ ...baseSimContext, rotation: 'assisted_combat' });
    rerender();
    await act(async () => {
      await result.current.submit();
    });

    expect(submittedBody?.rotation).toBe('assisted_combat');
  });

  it('keeps successful scenario jobs and reports failed definitions for retry', async () => {
    const scenarios = [
      { id: 'scenario-1', fightStyle: 'Patchwerk', targetCount: 1, fightLength: 300 },
      { id: 'scenario-2', fightStyle: 'LightMovement', targetCount: 1, fightLength: 300 },
      { id: 'scenario-3', fightStyle: 'HecticAddCleave', targetCount: 3, fightLength: 300 },
    ];
    const removeScenario = vi.fn();
    const clearScenarios = vi.fn();
    const fetchMock = vi.fn((url: string) => {
      if (url !== '/api/sim') return Promise.resolve(jsonResponse({}));
      const requestNumber = fetchMock.mock.calls.length;
      if (requestNumber === 1) return Promise.resolve(jsonResponse({ id: 'sim-1' }));
      if (requestNumber === 2) return Promise.reject(new Error('queue is full'));
      return Promise.resolve(jsonResponse({ id: 'sim-3' }));
    });
    vi.stubGlobal('fetch', fetchMock);

    simContextMock.mockReturnValue({
      ...baseSimContext,
      scenarios,
      removeScenario,
      clearScenarios,
    });
    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: 'mage="Alice"' }),
      })
    );

    await act(async () => {
      await result.current.submit();
    });

    expect(removeScenario).toHaveBeenCalledWith('scenario-1');
    expect(removeScenario).toHaveBeenCalledWith('scenario-3');
    expect(removeScenario).not.toHaveBeenCalledWith('scenario-2');
    expect(clearScenarios).not.toHaveBeenCalled();
    expect(result.current.submissionStatus).toMatchObject({
      submitted: [
        { id: 'sim-1', fightStyle: 'Patchwerk' },
        { id: 'sim-3', fightStyle: 'HecticAddCleave' },
      ],
      failed: [{ scenario: { id: 'scenario-2' }, error: 'Backend not reachable' }],
    });
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '1 scenario failed to submit',
        action: expect.objectContaining({ label: 'Retry failed' }),
      })
    );
    expect(pushMock).toHaveBeenCalledWith('/sim/sim-1');

    const notification = notifyMock.mock.calls[0]?.[0];
    await notification?.action?.onClick();
    expect(pushMock).toHaveBeenLastCalledWith('/');
  });

  it('keeps every scenario definition when the whole batch fails', async () => {
    const scenarios = [
      { id: 'scenario-1', fightStyle: 'Patchwerk', targetCount: 1, fightLength: 300 },
      { id: 'scenario-2', fightStyle: 'LightMovement', targetCount: 1, fightLength: 300 },
    ];
    const removeScenario = vi.fn();
    const clearScenarios = vi.fn();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sim') return Promise.reject(new Error('offline'));
      return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal('fetch', fetchMock);

    simContextMock.mockReturnValue({
      ...baseSimContext,
      scenarios,
      removeScenario,
      clearScenarios,
    });

    const { result } = renderHook(() =>
      useSimSubmit({
        endpoint: '/api/sim',
        buildPayload: () => ({ sim_type: 'quick', simc_input: 'mage="Alice"' }),
      })
    );
    await act(async () => {
      await result.current.submit();
    });

    expect(removeScenario).not.toHaveBeenCalled();
    expect(clearScenarios).not.toHaveBeenCalled();
    expect(result.current.submissionStatus).toMatchObject({
      submitted: [],
      failed: [
        { scenario: { id: 'scenario-1' }, error: 'Backend not reachable' },
        { scenario: { id: 'scenario-2' }, error: 'Backend not reachable' },
      ],
    });
    expect(result.current.error).toBe(
      'All 2 scenario submissions failed: Backend not reachable · Backend not reachable'
    );
    expect(pushMock).not.toHaveBeenCalled();
  });
});

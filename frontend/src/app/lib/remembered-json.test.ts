import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRemembered, fetchRemembered, lastRemembered } from './remembered-json';

const mocks = vi.hoisted(() => ({ fetchJson: vi.fn() }));
vi.mock('./api', () => ({ fetchJson: mocks.fetchJson }));

describe('remembered responses', () => {
  beforeEach(() => {
    clearRemembered();
    mocks.fetchJson.mockReset();
  });

  it('gives the last answer at once and keeps the same object while nothing changed', async () => {
    mocks.fetchJson.mockImplementation(async () => [{ id: 1 }]);
    expect(lastRemembered('/a')).toBeUndefined();
    const first = await fetchRemembered('/a');
    expect(lastRemembered('/a')).toBe(first);
    expect(await fetchRemembered('/a')).toBe(first);
    expect(mocks.fetchJson).toHaveBeenCalledTimes(2);
  });

  it('replaces the answer when the server has new data and keeps it when a request fails', async () => {
    mocks.fetchJson.mockResolvedValueOnce([1]).mockResolvedValueOnce([2]);
    await fetchRemembered('/a');
    await fetchRemembered('/a');
    expect(lastRemembered('/a')).toEqual([2]);
    mocks.fetchJson.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchRemembered('/a')).rejects.toThrow('offline');
    expect(lastRemembered('/a')).toEqual([2]);
  });
});

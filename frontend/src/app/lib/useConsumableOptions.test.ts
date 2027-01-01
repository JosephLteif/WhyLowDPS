import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useConsumableOptions } from './useConsumableOptions';

it('offers only items of the current expansion when the lists cannot be loaded', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    })
  );
  const { result } = renderHook(() => useConsumableOptions());
  await waitFor(() => expect(result.current.status).toBe('unavailable'));

  const { flasks, foods, potions, augments, tempEnchants } = result.current;
  for (const options of [flasks, foods, potions, augments, tempEnchants]) {
    expect(options.length).toBeGreaterThan(0);
    expect(options.every((option) => option.expansion === 11)).toBe(true);
  }
  expect(flasks.some((option) => /Tempered|Alchemical/.test(option.label))).toBe(false);
});

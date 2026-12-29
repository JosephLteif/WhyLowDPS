import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { slotItemKey, useTopGearState } from './useTopGearState';

type Options = Parameters<typeof useTopGearState>[0];

function setup(selectedUids: Record<string, Set<string>> = {}) {
  const onSelectionChange = vi.fn();
  const slot = (equipped: string, ...others: string[]) => ({
    equipped: { uid: equipped },
    alternatives: others.map((uid) => ({ uid })),
  });
  const { result } = renderHook(() =>
    useTopGearState({
      resolved: { slots: { neck: slot('worn', 'good', 'old'), back: slot('cloak', 'cape') } },
      selectedUids,
      onSelectionChange,
      onResolvedChange: vi.fn(),
      onItemAdded: vi.fn(),
    } as unknown as Options)
  );
  return { state: result.current, onSelectionChange };
}

const hidden = new Set([slotItemKey('neck', 'old')]);

describe('useTopGearState', () => {
  it('does not tick hidden items when selecting everything', () => {
    const { state, onSelectionChange } = setup();
    state.selectAll(hidden);
    expect(onSelectionChange).toHaveBeenCalledWith({
      neck: new Set(['worn', 'good']),
      back: new Set(['cloak', 'cape']),
    });
  });

  it('selects and clears one slot without touching the others', () => {
    const back = new Set(['cape']);
    const { state, onSelectionChange } = setup({ back });
    state.toggleSlotAll(['neck'], false, hidden);
    expect(onSelectionChange).toHaveBeenLastCalledWith({ neck: new Set(['worn', 'good']), back });
    state.toggleSlotAll(['neck'], true, hidden);
    expect(onSelectionChange).toHaveBeenLastCalledWith({ neck: new Set(), back });
  });
});

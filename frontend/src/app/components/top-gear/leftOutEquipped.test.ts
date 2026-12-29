import { describe, expect, it } from 'vitest';
import type { ResolveGearResponse } from '../../lib/types';
import { usableLeftOut } from './leftOutEquipped';

const item = (id: number, origin: string, slot: string) => ({
  uid: `${id}::${origin}:${slot}`,
  slot,
  item_id: id,
  origin,
  simc_string: '',
});
const slot = (name: string, worn: number, ...others: number[]) => ({
  equipped: item(worn, 'equipped', name),
  alternatives: others.map((id) => item(id, 'bags', name)),
});
const resolved = {
  slots: {
    neck: slot('neck', 100, 101),
    finger1: slot('finger1', 1, 2, 3, 4),
    finger2: slot('finger2', 2, 3, 4),
  },
} as unknown as ResolveGearResponse;

const tick = (name: string, ...ids: number[]) => ({
  [name]: new Set(ids.map((id) => item(id, 'bags', name).uid)),
});
const rings = (...ids: number[]) => ({ ...tick('finger1', ...ids), ...tick('finger2', ...ids) });

describe('usableLeftOut', () => {
  it('still wears the equipped item when nothing else is ticked', () => {
    expect(usableLeftOut(resolved, {}, ['neck'])).toEqual([]);
    expect(usableLeftOut(resolved, tick('neck', 101), ['neck'])).toEqual(['neck']);
  });

  it('keeps two different rings to wear', () => {
    const both = ['finger1', 'finger2'];
    expect(usableLeftOut(resolved, rings(3), ['finger1'])).toEqual(['finger1']);
    expect(usableLeftOut(resolved, rings(3), both)).toEqual([]);
    expect(usableLeftOut(resolved, rings(3, 4), both)).toEqual(both);
  });

  it('does not count a second copy of the ring that stays on', () => {
    expect(usableLeftOut(resolved, tick('finger1', 2), ['finger1'])).toEqual([]);
  });

  it('does not count a worn ring that is listed for the other slot', () => {
    const worn = item(1, 'equipped', 'finger2');
    const slots = { ...resolved.slots };
    slots.finger2 = {
      ...slots.finger2,
      alternatives: [worn as never, ...slots.finger2.alternatives],
    };
    const everything = { finger1: new Set<string>(), finger2: new Set([worn.uid]) };
    expect(usableLeftOut({ ...resolved, slots }, everything, ['finger1'])).toEqual([]);
  });

  it('ignores slots without an equipped item', () => {
    expect(usableLeftOut(resolved, {}, ['off_hand'])).toEqual([]);
  });
});

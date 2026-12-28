import { beforeEach, describe, expect, it } from 'vitest';
import {
  getSidebarLayout,
  loadHiddenSections,
  loadSidebarOrder,
  orderSidebarLabels,
  setSidebarLayout,
  SIDEBAR_DEFAULT_ORDER,
} from './sidebar-preferences';

const save = (key: string, value: unknown) =>
  localStorage.setItem(`whylowdps_sidebar_${key}`, JSON.stringify(value));

describe('sidebar preferences', () => {
  beforeEach(() => localStorage.clear());

  it('shows pages by default and remembers the other layouts', () => {
    expect(getSidebarLayout()).toBe('pages');
    setSidebarLayout('sections');
    expect(getSidebarLayout()).toBe('sections');
    setSidebarLayout('rail');
    expect(getSidebarLayout()).toBe('rail');
  });

  it('does not treat the default order saved by older versions as a choice', () => {
    save('order', [...SIDEBAR_DEFAULT_ORDER.sections, 'Settings']);
    expect(loadSidebarOrder()).toBeNull();
    save('order', ['Dashboard', 'Sim', 'Upgrades', 'Analysis', 'Dungeons & Routes', 'History']);
    expect(loadSidebarOrder()).toBeNull();
  });

  it('keeps an order the user changed and drops sections that no longer exist', () => {
    save('order', ['Upgrades', 'Settings', 'Old page', 'Dashboard']);
    const order = loadSidebarOrder();
    expect(order).toEqual(['Upgrades', 'Dashboard']);
    expect(orderSidebarLabels(['Dashboard', 'Queue', 'Upgrades'], 'pages', order)).toEqual([
      'Upgrades',
      'Dashboard',
      'Queue',
    ]);
  });

  it('carries over sections hidden in older versions, except My Characters', () => {
    save('visible', ['Dashboard', 'Sim', 'Upgrades', 'Dungeons & Routes', 'History', 'Queue']);
    expect(loadHiddenSections()).toEqual(['Analysis']);
    save('hidden', []);
    expect(loadHiddenSections()).toEqual([]);
  });

  it('ignores unreadable saved values', () => {
    localStorage.setItem('whylowdps_sidebar_order', '{oops');
    localStorage.setItem('whylowdps_sidebar_hidden', '7');
    expect(loadSidebarOrder()).toBeNull();
    expect(loadHiddenSections()).toEqual([]);
  });
});

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setQueueCount } from '../lib/queue-count';
import { setSidebarLayout } from '../lib/sidebar-preferences';
import Sidebar from './Sidebar';

const mocks = vi.hoisted(() => ({
  pathname: '/top-gear/',
  auth: { user: { role: 'user' } as { role: string } | null, lightMode: false },
}));

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('./AuthContext', () => ({ useAuth: () => mocks.auth }));

const current = () =>
  screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.pathname = '/top-gear/';
    mocks.auth = { user: { role: 'user' }, lightMode: false };
    act(() => setQueueCount(0));
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    window.scrollTo = vi.fn();
  });

  it('lists the most used pages without opening a menu', () => {
    render(<Sidebar />);
    for (const name of ['Top Gear', 'Quick Sim', 'Drop Finder', 'Wishlist', 'Roster', 'Settings']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(current().map((link) => link.textContent)).toEqual(['Top Gear']);
    expect(screen.queryByRole('link', { name: 'Stat Plot' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Analysis', expanded: false }));
    expect(screen.getByRole('link', { name: 'Stat Plot' })).toBeInTheDocument();
  });

  it('marks one page for the wishlist, trinkets and result pages', () => {
    for (const [path, name] of [
      ['/wishlist', 'Wishlist'],
      ['/upgrade/trinkets', 'Trinkets'],
      ['/sim/abc', 'History'],
      ['/character/eu/x/y', 'Roster'],
    ]) {
      mocks.pathname = path;
      const view = render(<Sidebar />);
      expect(current().map((link) => link.textContent)).toEqual([name]);
      view.unmount();
    }
  });

  it('can close the section of the current page in the menus layout', () => {
    setSidebarLayout('sections');
    render(<Sidebar />);
    expect(screen.queryByRole('link', { name: 'Drop Finder' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrades' }));
    expect(screen.getByRole('link', { name: 'Drop Finder' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sim', expanded: true }));
    expect(screen.queryByRole('link', { name: 'Top Gear' })).not.toBeInTheDocument();
  });

  it('collapses to a rail that opens pages beside it', () => {
    render(<Sidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upgrades' }));
    expect(screen.getByRole('link', { name: 'Drop Finder' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('link', { name: 'Drop Finder' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgrades' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(screen.getByRole('link', { name: 'Drop Finder' })).toBeInTheDocument();
  });

  it('keeps the slim rail as a layout of its own that can still be customized', () => {
    setSidebarLayout('rail');
    render(<Sidebar />);
    expect(screen.queryByRole('button', { name: 'Expand sidebar' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Customize sidebar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide Queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('link', { name: 'Queue' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgrades' })).toBeInTheDocument();
  });

  it('expands when a layout is picked while collapsed', () => {
    localStorage.setItem('whylowdps_sidebar_collapsed', '1');
    render(<Sidebar />);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    act(() => setSidebarLayout('pages'));
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
  });

  it('reorders sections with the keyboard and resets them', () => {
    render(<Sidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Customize sidebar' }));
    const names = () =>
      within(screen.getByRole('list'))
        .getAllByRole('listitem')
        .map((row) => row.textContent);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move History' }), { key: 'ArrowUp' });
    expect(names().slice(0, 2)).toEqual(['History', 'Dashboard']);
    expect(JSON.parse(localStorage.getItem('whylowdps_sidebar_order')!)[0]).toBe('History');
    fireEvent.click(screen.getByRole('button', { name: /^Reset order/ }));
    expect(names().slice(0, 2)).toEqual(['Dashboard', 'History']);
    expect(localStorage.getItem('whylowdps_sidebar_order')).toBeNull();
  });

  it('counts unfinished sims on Queue and hides account pages, but keeps Settings, without Battle.net', () => {
    mocks.auth = { user: null, lightMode: true };
    render(<Sidebar />);
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByText('My Characters')).not.toBeInTheDocument();
    act(() => setQueueCount(2));
    expect(screen.getByRole('link', { name: /Queue.*2 sims in the queue/ })).toBeInTheDocument();
  });
});

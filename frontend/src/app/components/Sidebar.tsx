'use client';

import {
  Globe,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL, fetchJson, isHostedPrivate } from '../lib/api';
import { DISCORD_INVITE_URL } from '../lib/links';
import { useQueueCount } from '../lib/queue-count';
import {
  loadHiddenSections,
  loadSidebarOrder,
  orderSidebarLabels,
  saveHiddenSections,
  saveSidebarOrder,
  SIDEBAR_LAYOUT_EVENT,
  useSidebarLayout,
} from '../lib/sidebar-preferences';
import { SIMC_RUNTIME_UPDATED_EVENT } from '../lib/simc-runtime-release';
import { APP_VERSION_WITH_PREFIX } from '../lib/version';
import { useAuth } from './AuthContext';
import {
  isCurrentPage,
  NAV_SECTIONS,
  sectionPages,
  SETTINGS_PAGE,
  type NavPage,
} from './sidebar/nav-items';
import SidebarEditor from './sidebar/SidebarEditor';
import SidebarNav, { PageLink } from './sidebar/SidebarNav';
import SidebarRail, { SidebarRailLink } from './sidebar/SidebarRail';

const APP_WEBSITE_URL = 'https://josephlteif.github.io/WhyLowDPS/';
const SIDEBAR_COLLAPSED_KEY = 'whylowdps_sidebar_collapsed';

type SimcRuntimeSidebarStatus = {
  channel?: string | null;
  version?: string | null;
};

function formatSimcSidebarVersion(version: string | null | undefined): string {
  if (!version) return 'Unavailable';
  const match = version.match(/^(?:[^-]+-)?(\d{8})(\d{4})?$/);
  if (!match) return version;

  const [, datePart, timePart] = match;
  const date = `${datePart.slice(0, 4)}-${datePart.slice(4, 6)}-${datePart.slice(6, 8)}`;
  return timePart ? `${date} ${timePart.slice(0, 2)}:${timePart.slice(2, 4)}` : date;
}

function IconButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={FOOTER_ICON_CLASS}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
    </button>
  );
}

const FOOTER_ICON_CLASS =
  'inline-flex h-11 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/5 hover:text-white xl:h-8 xl:w-8';

export default function Sidebar() {
  const pathname = usePathname();
  const normalizedPath = pathname === '/' ? pathname : pathname.replace(/\/$/, '');
  const queueCount = useQueueCount();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [customOrder, setCustomOrder] = useState<string[] | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const mobileCloseRef = useRef<HTMLButtonElement | null>(null);
  const { user, lightMode } = useAuth();
  const hasAccount = Boolean(user) && !lightMode;
  const [simcRuntimeStatus, setSimcRuntimeStatus] = useState<SimcRuntimeSidebarStatus | null>(null);
  const chosenLayout = useSidebarLayout();
  // The drawer on small screens always has room for the full sidebar.
  const layout = chosenLayout === 'rail' && isNarrowViewport ? 'pages' : chosenLayout;
  const isRail = !isNarrowViewport && !isEditMode && (isCollapsed || layout === 'rail');

  useEffect(() => {
    let cancelled = false;
    const loadSimcRuntimeStatus = () => {
      if (!isHostedPrivate || user?.role !== 'admin') {
        setSimcRuntimeStatus(null);
        return;
      }

      void fetchJson<SimcRuntimeSidebarStatus>(`${API_URL}/api/admin/simc-runtime`, {
        cache: 'no-store',
      })
        .then((status) => {
          if (!cancelled) setSimcRuntimeStatus(status);
        })
        .catch(() => {
          if (!cancelled) setSimcRuntimeStatus(null);
        });
    };

    loadSimcRuntimeStatus();
    window.addEventListener(SIMC_RUNTIME_UPDATED_EVENT, loadSimcRuntimeStatus);

    return () => {
      cancelled = true;
      window.removeEventListener(SIMC_RUNTIME_UPDATED_EVENT, loadSimcRuntimeStatus);
    };
  }, [user?.role]);

  const sections = useMemo(() => {
    const available = NAV_SECTIONS.filter((section) => hasAccount || !section.needsAccount);
    const labels = available.map((section) => section.label);
    return orderSidebarLabels(labels, layout, customOrder).map((label) =>
      available.find((section) => section.label === label)!
    );
  }, [customOrder, hasAccount, layout]);
  const visibleSections = sections.filter((section) => !hidden.includes(section.label));
  const currentPage = [...sections.flatMap(sectionPages), SETTINGS_PAGE].find((page) =>
    isCurrentPage(page, normalizedPath)
  );

  useEffect(() => {
    try {
      setIsCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');
    } catch {
      // Start expanded when storage is unavailable.
    }
    setCustomOrder(loadSidebarOrder());
    setHidden(loadHiddenSections());
  }, []);

  useEffect(() => {
    // Keep JS breakpoint aligned with Tailwind `xl` (`min-width: 1280px`).
    // Using `< 1280` avoids the 1280px dead zone where toggle and sidebar can both be hidden.
    const media = window.matchMedia('(max-width: 1279px)');
    const syncNarrow = () => setIsNarrowViewport(media.matches);
    syncNarrow();
    media.addEventListener('change', syncNarrow);
    return () => media.removeEventListener('change', syncNarrow);
  }, []);

  useEffect(() => {
    if (!isNarrowViewport) {
      setIsMobileOpen(false);
      return;
    }
    const onToggle = () => setIsMobileOpen((v) => !v);
    window.addEventListener('whylowdps:toggle-sidebar', onToggle);
    return () => window.removeEventListener('whylowdps:toggle-sidebar', onToggle);
  }, [isNarrowViewport]);

  useEffect(() => {
    if (!isNarrowViewport || !isMobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = 'hidden';
    mobileCloseRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [isMobileOpen, isNarrowViewport]);

  useEffect(() => {
    const width = isNarrowViewport ? '0rem' : isRail ? '5.25rem' : '16.5rem';
    document.documentElement.style.setProperty('--sidebar-width', width);
    document.body.style.setProperty('--sidebar-width', width);
  }, [isNarrowViewport, isRail]);

  const collapse = (next: boolean) => {
    setIsCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      // The sidebar still collapses when storage is unavailable.
    }
  };

  useEffect(() => {
    // Someone who picks a layout wants to see it, not the collapsed version.
    const onLayoutPicked = () => collapse(false);
    window.addEventListener(SIDEBAR_LAYOUT_EVENT, onLayoutPicked);
    return () => window.removeEventListener(SIDEBAR_LAYOUT_EVENT, onLayoutPicked);
  }, []);

  const updateOrder = (order: string[] | null) => {
    setCustomOrder(order);
    saveSidebarOrder(order);
  };

  const updateHidden = (next: string[]) => {
    setHidden(next);
    saveHiddenSections(next);
  };

  const handleNavigate = (page: NavPage) => {
    if (page.href === normalizedPath) window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    setIsMobileOpen(false);
  };

  return (
    <>
      {isNarrowViewport && isMobileOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px]"
          style={{ top: 'var(--app-header-height)' }}
        />
      )}
      <aside
        aria-label="App navigation"
        inert={isNarrowViewport && !isMobileOpen}
        className={`border-border bg-surface fixed bottom-0 left-0 z-50 flex flex-col border-r pt-3 pb-3 shadow-2xl transition-[width,translate] duration-200 motion-reduce:transition-none ${
          isRail ? 'w-[5.25rem]' : 'w-[min(18rem,calc(100vw-1rem))] xl:w-[16.5rem]'
        } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full xl:translate-x-0'}`}
        style={{ top: 'var(--app-header-height)' }}
      >
        <button
          ref={mobileCloseRef}
          type="button"
          onClick={() => setIsMobileOpen(false)}
          className="border-border bg-surface-2 mx-3 mb-2 inline-flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm font-semibold text-zinc-200 xl:hidden"
          aria-label="Close navigation"
        >
          Close navigation
          <X className="h-4 w-4 text-zinc-400" strokeWidth={2} />
        </button>

        <nav aria-label="Pages" className={`flex min-h-0 flex-1 flex-col ${isRail ? '' : 'px-3'}`}>
          {isRail ? (
            <SidebarRail
              sections={visibleSections}
              currentPage={currentPage}
              queueCount={queueCount}
              onNavigate={handleNavigate}
            />
          ) : isEditMode ? (
            <SidebarEditor
              sections={sections}
              hidden={hidden}
              canReset={customOrder !== null || hidden.length > 0}
              onReorder={updateOrder}
              onHiddenChange={updateHidden}
              onReset={() => {
                updateOrder(null);
                updateHidden([]);
              }}
              onDone={() => setIsEditMode(false)}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pb-2">
              <SidebarNav
                sections={visibleSections}
                layout={layout === 'rail' ? 'pages' : layout}
                currentPage={currentPage}
                queueCount={queueCount}
                onNavigate={handleNavigate}
              />
            </div>
          )}
        </nav>

        <div className={`border-border border-t pt-2 ${isRail ? 'mx-1.5' : 'mx-3'}`}>
          {(hasAccount || lightMode) &&
            (isRail ? (
              <SidebarRailLink
                page={SETTINGS_PAGE}
                active={currentPage === SETTINGS_PAGE}
                onNavigate={() => handleNavigate(SETTINGS_PAGE)}
              />
            ) : (
              <PageLink
                page={SETTINGS_PAGE}
                active={currentPage === SETTINGS_PAGE}
                onNavigate={() => handleNavigate(SETTINGS_PAGE)}
              />
            ))}
          {isRail ? (
            <div className="flex justify-center pt-1">
              {layout === 'rail' ? (
                <IconButton
                  icon={SlidersHorizontal}
                  label="Customize sidebar"
                  onClick={() => setIsEditMode(true)}
                />
              ) : (
                <IconButton
                  icon={PanelLeftOpen}
                  label="Expand sidebar"
                  onClick={() => collapse(false)}
                />
              )}
            </div>
          ) : (
            <>
              {simcRuntimeStatus && (
                <div
                  aria-label="SimC runtime status"
                  className="px-3 pt-2 text-xs leading-tight text-zinc-400"
                >
                  <div className="font-medium text-zinc-300">
                    SimC {simcRuntimeStatus.channel === 'nightly' ? 'Nightly' : 'Weekly'}
                  </div>
                  <div>{formatSimcSidebarVersion(simcRuntimeStatus.version)}</div>
                </div>
              )}
              <div className="flex items-center pt-1 pl-3">
                <span className="mr-auto text-xs text-zinc-400">{APP_VERSION_WITH_PREFIX}</span>
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Join Discord"
                  title="Join Discord"
                  className={FOOTER_ICON_CLASS}
                >
                  <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </a>
                <a
                  href={APP_WEBSITE_URL}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open WhyLowDPS website"
                  title="Open WhyLowDPS website"
                  className={FOOTER_ICON_CLASS}
                >
                  <Globe className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </a>
                <IconButton
                  icon={SlidersHorizontal}
                  label="Customize sidebar"
                  onClick={() => setIsEditMode((value) => !value)}
                />
                {!isNarrowViewport && layout !== 'rail' && (
                  <IconButton
                    icon={PanelLeftClose}
                    label="Collapse sidebar"
                    onClick={() => {
                      setIsEditMode(false);
                      collapse(true);
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

'use client';

import Link from 'next/link';
import { useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { useDismissOnOutside } from '../../lib/useDismissOnOutside';
import { navTourTarget, sectionPages, type NavPage, type NavSection } from './nav-items';
import { PageLink, QueueBadge } from './SidebarNav';

const tileClass = (active: boolean) =>
  `relative flex h-[58px] w-full flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors ${
    active ? 'bg-gold/15 text-gold' : 'text-zinc-300 hover:bg-white/5 hover:text-white'
  }`;

export function SidebarRailLink({
  page,
  active,
  onNavigate,
  children,
}: {
  page: NavPage;
  active: boolean;
  onNavigate: () => void;
  children?: ReactNode;
}) {
  return (
    <Link
      href={page.href}
      aria-current={active ? 'page' : undefined}
      draggable={false}
      onClick={onNavigate}
      className={tileClass(active)}
    >
      <page.icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
      {page.label}
      {children}
    </Link>
  );
}

interface SidebarRailProps {
  sections: NavSection[];
  currentPage: NavPage | undefined;
  queueCount: number;
  onNavigate: (page: NavPage) => void;
}

/** The collapsed sidebar. Sections open their pages in a panel beside the rail. */
export default function SidebarRail({
  sections,
  currentPage,
  queueCount,
  onNavigate,
}: SidebarRailProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState<{ label: string; top: number } | null>(null);
  const openSection = open && sections.find((section) => section.label === open.label);

  useDismissOnOutside(rootRef, open !== null, () => {
    if (rootRef.current?.querySelector('[data-rail-panel]')?.contains(document.activeElement)) {
      triggerRef.current?.focus();
    }
    setOpen(null);
  });

  const toggle = (section: NavSection, event: MouseEvent<HTMLButtonElement>) => {
    const root = rootRef.current;
    if (open?.label === section.label || !root) {
      setOpen(null);
      return;
    }
    triggerRef.current = event.currentTarget;
    const rootBox = root.getBoundingClientRect();
    const panelHeight = 52 + sectionPages(section).length * 40;
    const top = event.currentTarget.getBoundingClientRect().top - rootBox.top;
    setOpen({
      label: section.label,
      top: Math.max(0, Math.min(top, rootBox.height - panelHeight)),
    });
  };

  const closeWhenFocusLeaves = (event: FocusEvent) => {
    if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget as Node)) {
      setOpen(null);
    }
  };

  return (
    <div ref={rootRef} className="relative min-h-0 flex-1" onBlur={closeWhenFocusLeaves}>
      <ul
        className="flex h-full [scrollbar-width:none] flex-col gap-0.5 overflow-y-auto px-1.5"
        onScroll={() => setOpen(null)}
      >
        {sections.map((section) => {
          const active = sectionPages(section).some((page) => page === currentPage);
          const isOpen = open?.label === section.label;
          return (
            <li key={section.label} data-tour={navTourTarget(section.label)}>
              {section.page ? (
                <SidebarRailLink
                  page={section.page}
                  active={active}
                  onNavigate={() => onNavigate(section.page!)}
                >
                  {section.page.href === '/queue' && (
                    <QueueBadge count={queueCount} className="absolute top-1 left-1/2 ml-1" />
                  )}
                </SidebarRailLink>
              ) : (
                <button
                  type="button"
                  aria-label={section.label}
                  aria-expanded={isOpen}
                  onClick={(event) => toggle(section, event)}
                  className={`${tileClass(active)} ${isOpen && !active ? 'bg-white/10 text-white' : ''}`}
                >
                  <section.icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
                  {section.shortLabel ?? section.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {open && openSection && (
        <div
          data-rail-panel
          key={openSection.label}
          className="absolute left-full ml-1.5 w-56 rounded-lg border border-white/10 bg-[#18181b] p-2 shadow-xl"
          style={{ top: open.top }}
        >
          <h2 id="sidebar-rail-panel" className="px-3 py-1.5 text-[13px] font-medium text-zinc-400">
            {openSection.label}
          </h2>
          <ul
            aria-labelledby="sidebar-rail-panel"
            className="flex flex-col gap-0.5"
            ref={(list) => list?.querySelector('a')?.focus({ preventScroll: true })}
          >
            {sectionPages(openSection).map((page) => (
              <li key={page.href}>
                <PageLink
                  page={page}
                  active={page === currentPage}
                  onNavigate={() => {
                    setOpen(null);
                    onNavigate(page);
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

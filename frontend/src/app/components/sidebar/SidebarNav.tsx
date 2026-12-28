'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { SidebarLayout } from '../../lib/sidebar-preferences';
import { navTourTarget, sectionPages, type NavPage, type NavSection } from './nav-items';

const OPEN_KEY = 'whylowdps_sidebar_open_sections';

export function QueueBadge({ count, className = '' }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      className={`bg-gold inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-xs font-semibold text-black tabular-nums ${className}`}
    >
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{`, ${count} ${count === 1 ? 'sim' : 'sims'} in the queue`}</span>
    </span>
  );
}

export function PageLink({
  page,
  active,
  onNavigate,
  showIcon = true,
  children,
}: {
  page: NavPage;
  active: boolean;
  onNavigate: () => void;
  showIcon?: boolean;
  children?: ReactNode;
}) {
  return (
    <Link
      href={page.href}
      aria-current={active ? 'page' : undefined}
      draggable={false}
      onClick={onNavigate}
      className={`group flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors xl:min-h-[38px] ${
        active ? 'bg-gold/15 text-gold' : 'text-zinc-200 hover:bg-white/5 hover:text-white'
      }`}
    >
      {showIcon && (
        <page.icon
          className={`h-5 w-5 shrink-0 ${active ? '' : 'text-zinc-400 group-hover:text-zinc-200'}`}
          strokeWidth={1.75}
        />
      )}
      <span className="min-w-0 flex-1 truncate">{page.label}</span>
      {children}
    </Link>
  );
}

interface SidebarNavProps {
  sections: NavSection[];
  layout: Exclude<SidebarLayout, 'rail'>;
  currentPage: NavPage | undefined;
  queueCount: number;
  onNavigate: (page: NavPage) => void;
}

export default function SidebarNav({
  sections,
  layout,
  currentPage,
  queueCount,
  onNavigate,
}: SidebarNavProps) {
  const id = useId();
  // Only holds sections the user opened or closed. The others follow the current page.
  const [openChoices, setOpenChoices] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(OPEN_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setOpenChoices(saved as Record<string, boolean>);
    } catch {
      // Start with the default when the saved value is unreadable.
    }
  }, []);

  const choose = (label: string, open: boolean) => {
    const next = { ...openChoices, [label]: open };
    setOpenChoices(next);
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(next));
    } catch {
      // The section still opens when storage is unavailable.
    }
  };

  return (
    <ul className="flex flex-col gap-0.5">
      {sections.map((section, index) => {
        const pages = sectionPages(section);
        const isGroup = layout === 'pages' && !section.page && !section.foldable;
        const previous = sections[index - 1];
        const followsGroup =
          layout === 'pages' && previous && !previous.page && !previous.foldable && !isGroup;
        const holdsCurrent = pages.some((page) => page === currentPage);
        const links = (showIcon: boolean) =>
          pages.map((page) => (
            <li key={page.href}>
              <PageLink
                page={page}
                active={page === currentPage}
                showIcon={showIcon}
                onNavigate={() => onNavigate(page)}
              />
            </li>
          ));

        if (section.page) {
          const page = section.page;
          return (
            <li
              key={section.label}
              data-tour={navTourTarget(section.label)}
              className={followsGroup ? 'mt-3' : ''}
            >
              <PageLink
                page={page}
                active={page === currentPage}
                onNavigate={() => onNavigate(page)}
              >
                {page.href === '/queue' && <QueueBadge count={queueCount} />}
              </PageLink>
            </li>
          );
        }

        const listId = `${id}-${index}`;
        if (isGroup) {
          return (
            <li
              key={section.label}
              data-tour={navTourTarget(section.label)}
              className={index > 0 ? 'mt-3' : ''}
            >
              <h2 id={listId} className="px-3 py-1 text-[13px] font-medium text-zinc-400">
                {section.label}
              </h2>
              <ul aria-labelledby={listId} className="flex flex-col gap-0.5">
                {links(true)}
              </ul>
            </li>
          );
        }

        const isOpen = openChoices[section.label] ?? holdsCurrent;
        const Chevron = isOpen ? ChevronDown : ChevronRight;
        return (
          <li
            key={section.label}
            data-tour={navTourTarget(section.label)}
            className={followsGroup ? 'mt-3' : ''}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={isOpen ? listId : undefined}
              onClick={() => choose(section.label, !isOpen)}
              className={`group flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium transition-colors hover:bg-white/5 xl:min-h-[38px] ${
                holdsCurrent && !isOpen ? 'bg-gold/15 text-gold' : 'text-zinc-200 hover:text-white'
              }`}
            >
              <section.icon
                className={`h-5 w-5 shrink-0 ${
                  holdsCurrent ? 'text-gold' : 'text-zinc-400 group-hover:text-zinc-200'
                }`}
                strokeWidth={1.75}
              />
              <span className="min-w-0 flex-1 truncate">{section.label}</span>
              <Chevron className="h-4 w-4 shrink-0 text-zinc-400" />
            </button>
            {isOpen && (
              <ul
                id={listId}
                className="border-border mt-0.5 ml-[21px] flex flex-col gap-0.5 border-l pl-2.5"
              >
                {links(layout === 'pages')}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

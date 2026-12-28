'use client';

import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export default function CollapsibleSection({
  title,
  defaultOpen = true,
  pinned,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  /** Stays visible below the title when the section is closed. */
  pinned?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="border-border/60 flex w-full items-center justify-between border-b bg-white/[0.01] px-5 py-3.5 text-left transition-colors hover:bg-white/[0.03]"
      >
        <h2 className="section-title">{title}</h2>
        <ChevronDown
          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>
      {pinned}
      {open && <div className="p-5">{children}</div>}
    </div>
  );
}

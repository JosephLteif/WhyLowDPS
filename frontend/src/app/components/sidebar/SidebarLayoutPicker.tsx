'use client';

import {
  setSidebarLayout,
  useSidebarLayout,
  type SidebarLayout,
} from '../../lib/sidebar-preferences';

const OPTIONS: { value: SidebarLayout; label: string }[] = [
  { value: 'pages', label: 'Pages in view' },
  { value: 'sections', label: 'Menus' },
  { value: 'rail', label: 'Slim rail' },
];

export default function SidebarLayoutPicker({ fullWidth = false }: { fullWidth?: boolean }) {
  const layout = useSidebarLayout();
  return (
    <div
      role="group"
      aria-label="Sidebar layout"
      className={`border-border bg-surface-2 rounded-lg border p-1 ${fullWidth ? 'flex' : 'inline-flex'}`}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={layout === option.value}
          onClick={() => setSidebarLayout(option.value)}
          className={`rounded-md font-semibold whitespace-nowrap transition-colors ${
            fullWidth ? 'flex-1 px-1 py-1.5 text-xs' : 'px-4 py-2 text-sm'
          } ${
            layout === option.value ? 'bg-gold/[0.12] text-gold' : 'text-zinc-300 hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

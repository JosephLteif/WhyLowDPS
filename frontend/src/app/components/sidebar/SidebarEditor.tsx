'use client';

import { Eye, EyeOff, GripVertical } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { NavSection } from './nav-items';
import SidebarLayoutPicker from './SidebarLayoutPicker';

interface SidebarEditorProps {
  sections: NavSection[];
  hidden: string[];
  canReset: boolean;
  onReorder: (labels: string[]) => void;
  onHiddenChange: (hidden: string[]) => void;
  onReset: () => void;
  onDone: () => void;
}

export default function SidebarEditor({
  sections,
  hidden,
  canReset,
  onReorder,
  onHiddenChange,
  onReset,
  onDone,
}: SidebarEditorProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const labels = sections.map((section) => section.label);
  const visibleCount = labels.filter((label) => !hidden.includes(label)).length;

  const moveTo = (label: string, index: number) => {
    const target = Math.max(0, Math.min(labels.length - 1, index));
    if (labels[target] === label) return;
    const next = labels.filter((other) => other !== label);
    next.splice(target, 0, label);
    onReorder(next);
  };

  const indexAt = (y: number) => {
    const rows = Array.from(listRef.current?.children ?? []);
    const index = rows.findIndex((row) => y < row.getBoundingClientRect().bottom);
    return index === -1 ? rows.length - 1 : index;
  };

  const moveToRef = useRef(moveTo);
  moveToRef.current = moveTo;

  useEffect(() => {
    if (!dragging) return;
    // Listen on the window: moving a row in the list ends pointer capture on its handle.
    const onMove = (event: PointerEvent) => moveToRef.current(dragging, indexAt(event.clientY));
    const onEnd = () => setDragging(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [dragging]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between pl-3">
        <h2 className="text-sm font-semibold text-white">Customize sidebar</h2>
        <button
          type="button"
          autoFocus
          onClick={onDone}
          className="text-gold hover:bg-gold/10 h-9 rounded-lg px-3 text-sm font-semibold transition-colors"
        >
          Done
        </button>
      </div>
      <SidebarLayoutPicker fullWidth />
      <ul
        ref={listRef}
        className={`min-h-0 flex-1 overflow-y-auto ${dragging ? 'cursor-grabbing select-none' : ''}`}
      >
        {sections.map((section, index) => {
          const isHidden = hidden.includes(section.label);
          return (
            <li
              key={section.label}
              className={`flex h-11 items-center rounded-lg ${
                dragging === section.label ? 'bg-gold/10' : ''
              }`}
            >
              <button
                type="button"
                aria-label={`Move ${section.label}`}
                title="Drag, or use the up and down arrow keys"
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  const grip = event.currentTarget;
                  moveTo(section.label, index + (event.key === 'ArrowUp' ? -1 : 1));
                  requestAnimationFrame(() => grip.focus());
                }}
                onPointerDown={(event) => {
                  if (event.pointerType === 'mouse' && event.button !== 0) return;
                  setDragging(section.label);
                }}
                className="flex h-9 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white active:cursor-grabbing"
              >
                <GripVertical className="h-4 w-4" />
              </button>
              <section.icon
                className={`h-5 w-5 shrink-0 ${isHidden ? 'text-zinc-400' : 'text-zinc-400'}`}
                strokeWidth={1.75}
              />
              <span
                className={`min-w-0 flex-1 truncate pl-2 text-sm font-medium ${
                  isHidden ? 'text-zinc-400 line-through' : 'text-zinc-200'
                }`}
              >
                {section.label}
              </span>
              <button
                type="button"
                aria-label={`${isHidden ? 'Show' : 'Hide'} ${section.label}`}
                title={isHidden ? 'Show' : 'Hide'}
                disabled={!isHidden && visibleCount <= 1}
                onClick={() =>
                  onHiddenChange(
                    isHidden
                      ? hidden.filter((label) => label !== section.label)
                      : [...hidden, section.label]
                  )
                }
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white disabled:opacity-40"
              >
                {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </li>
          );
        })}
      </ul>
      {canReset && (
        <button
          type="button"
          onClick={onReset}
          className="mb-2 self-start rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-white/5 hover:text-white"
        >
          Reset order and hidden sections
        </button>
      )}
    </div>
  );
}

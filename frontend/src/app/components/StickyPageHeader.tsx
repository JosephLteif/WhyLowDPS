'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface StickyPageHeaderProps {
  left?: ReactNode;
  right?: ReactNode;
  /** Replaces `left` and `right` with one row that lays itself out. */
  children?: ReactNode;
  /** No box until the header sticks, for a header that titles the cards below it. */
  flat?: boolean;
  topClassName?: string;
  className?: string;
}

/** Whether the header is held at its sticky position instead of its place in the page. */
function useStuck() {
  const markerRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const marker = markerRef.current;
    const header = headerRef.current;
    if (!marker || !header) return;
    // Compares positions instead of using IntersectionObserver, which reports nothing when a jump
    // takes the marker from below the screen to above it.
    const update = () => {
      const top = parseFloat(getComputedStyle(header).top) || 0;
      setStuck(marker.getBoundingClientRect().top < top - 1);
    };
    update();
    // Capture also hears the page's own scroll container.
    window.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, []);

  return { markerRef, headerRef, stuck };
}

export default function StickyPageHeader({
  left,
  right,
  children,
  flat = false,
  topClassName = 'top-[var(--app-header-height)]',
  className = '',
}: StickyPageHeaderProps) {
  const { markerRef, headerRef, stuck } = useStuck();
  // Stuck, it hangs from the app header: solid, square on top, with a shadow over the content.
  const look = stuck
    ? 'rounded-b-xl border-zinc-600/70 border-t-transparent bg-surface shadow-[0_12px_24px_-8px_rgba(0,0,0,0.8)]'
    : flat
      ? 'border-transparent'
      : 'rounded-lg border-border/70 bg-surface/95 shadow-md';

  return (
    <>
      <div ref={markerRef} aria-hidden="true" className="!mt-0 !-mb-px h-px" />
      <div ref={headerRef} className={`sticky ${topClassName} z-30 ${className}`.trim()}>
        <div
          data-stuck={stuck}
          className={`border px-4 py-2 transition-shadow duration-150 ${look}`}
        >
          {children ?? (
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0">{left}</div>
              {right ? <div className="shrink-0 self-start sm:self-auto">{right}</div> : null}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

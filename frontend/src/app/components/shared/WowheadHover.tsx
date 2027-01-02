import type { MouseEvent, ReactNode } from 'react';

interface WowheadHoverProps {
  kind?: 'item' | 'spell';
  id?: number;
  /** Extra tooltip data, such as bonus IDs and the item level. */
  data?: string;
  className?: string;
  children: ReactNode;
}

/**
 * The Wowhead tooltip for content inside a button or a label. Wowhead only reacts to real links,
 * so this is one, but a click still goes to the button or the label.
 */
export default function WowheadHover({
  kind = 'item',
  id,
  data,
  className,
  children,
}: WowheadHoverProps) {
  if (!id || id <= 0) return <span className={className}>{children}</span>;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    // A click bubbles up to a button by itself. A label ignores clicks on links inside it.
    event.currentTarget.closest('label')?.control?.click();
  };

  return (
    <a
      href={`https://www.wowhead.com/${kind}=${id}`}
      data-wowhead={[`${kind}=${id}`, data].filter(Boolean).join('&')}
      // On touch the first tap would open the tooltip instead of choosing.
      data-disable-wowhead-touch-tooltip="true"
      target="_blank"
      rel="noopener noreferrer"
      tabIndex={-1}
      draggable={false}
      onClick={handleClick}
      className={className}
    >
      {children}
    </a>
  );
}

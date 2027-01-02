import type { MouseEvent, ReactNode } from 'react';

interface WowheadHoverProps {
  kind?: 'item' | 'spell';
  id?: number;
  /** Extra tooltip data, such as bonus IDs and the item level. */
  data?: string;
  className?: string;
  /** Hides it from screen readers, for an icon next to its name. */
  decorative?: boolean;
  children: ReactNode;
}

/**
 * The Wowhead tooltip for content inside a button or a label. Wowhead only reacts to real links,
 * so this is one, but a click still goes to the button or the label. Anywhere else it opens Wowhead.
 */
export default function WowheadHover({
  kind = 'item',
  id,
  data,
  className,
  decorative,
  children,
}: WowheadHoverProps) {
  if (!id || id <= 0) return <span className={className}>{children}</span>;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const owner = event.currentTarget.closest<HTMLButtonElement | HTMLLabelElement>(
      'button, label'
    );
    if (!owner) return;
    event.preventDefault();
    // The link took the focus, and the keyboard has to keep working on the button or the input.
    const control = owner instanceof HTMLLabelElement ? owner.control : owner;
    control?.focus();
    // A click bubbles up to a button by itself. A label ignores clicks on links inside it.
    if (control !== owner) control?.click();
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
      aria-hidden={decorative || undefined}
      draggable={false}
      onClick={handleClick}
      className={className}
    >
      {children}
    </a>
  );
}

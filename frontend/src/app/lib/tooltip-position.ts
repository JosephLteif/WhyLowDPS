const GAP = 8;
const EDGE = 8;

export type TooltipSide = 'top' | 'bottom';

/** The preferred side when the tooltip fits there, else the side with more room. */
export function chooseTooltipSide(
  anchor: Pick<DOMRect, 'top' | 'bottom'>,
  height: number,
  viewportHeight: number,
  preferred: TooltipSide
): TooltipSide {
  const room = { top: anchor.top, bottom: viewportHeight - anchor.bottom };
  const other = preferred === 'top' ? 'bottom' : 'top';
  const needed = height + GAP + EDGE;
  if (room[preferred] >= needed) return preferred;
  if (room[other] >= needed) return other;
  return room[preferred] >= room[other] ? preferred : other;
}

/** Places an `.app-tooltip` next to its anchor, always inside the window. */
export function placeTooltip(
  bubble: HTMLElement,
  anchor: DOMRect,
  preferred: TooltipSide = 'top'
): void {
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  const center = anchor.left + anchor.width / 2;
  const left = Math.max(EDGE, Math.min(center - width / 2, window.innerWidth - width - EDGE));
  const side = chooseTooltipSide(anchor, height, window.innerHeight, preferred);
  bubble.style.left = `${left}px`;
  bubble.style.top = `${side === 'top' ? anchor.top - GAP - height : anchor.bottom + GAP}px`;
  bubble.style.setProperty(
    '--tooltip-arrow',
    `${Math.max(10, Math.min(center - left, width - 10))}px`
  );
  bubble.dataset.side = side;
}

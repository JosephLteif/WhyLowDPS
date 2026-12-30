'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeTooltip } from '../../lib/tooltip-position';

const OPEN_DELAY = 250;

interface OpenTooltip {
  text: string;
  anchor: DOMRect;
}

/** A title that only repeats the text next to the mouse says nothing, unless that text is cut off. */
function repeatsVisibleText(element: HTMLElement, text: string): boolean {
  if (element.textContent?.trim() !== text) return false;
  return [element, ...element.querySelectorAll<HTMLElement>('*')].every(
    (node) =>
      node.scrollWidth <= node.clientWidth + 1 || getComputedStyle(node).overflow === 'visible'
  );
}

/**
 * Shows every `title` in the app as a tooltip in the app's own style instead of the browser's.
 *
 * The title is emptied while the mouse is on the element, which stops the browser from drawing its
 * own, and put back afterwards.
 */
export default function TooltipLayer() {
  const [open, setOpen] = useState<OpenTooltip | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let element: HTMLElement | null = null;
    let text = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let addedLabel = false;

    const show = () => {
      if (!element?.isConnected || !text || repeatsVisibleText(element, text)) {
        setOpen(null);
        return;
      }
      setOpen({ text, anchor: element.getBoundingClientRect() });
    };

    // The app can change or remove the title while it is showing.
    const observer = new MutationObserver(() => {
      if (!element) return;
      const next = element.getAttribute('title');
      if (next === '') return;
      text = next ?? '';
      if (addedLabel) element.setAttribute('aria-label', text);
      if (next) element.setAttribute('title', '');
      setOpen((current) => (current && text ? { ...current, text } : null));
    });

    const leave = () => {
      clearTimeout(timer);
      observer.disconnect();
      if (element) {
        if (text && element.getAttribute('title') === '') element.setAttribute('title', text);
        if (addedLabel) element.removeAttribute('aria-label');
      }
      element = null;
      text = '';
      addedLabel = false;
      setOpen(null);
    };

    const enter = (target: HTMLElement) => {
      leave();
      const title = target.getAttribute('title');
      if (!title) return;
      element = target;
      text = title;
      // Icon buttons can have the title as their only name.
      if (
        !target.textContent?.trim() &&
        !target.matches('[aria-label], [aria-labelledby], [alt]')
      ) {
        target.setAttribute('aria-label', title);
        addedLabel = true;
      }
      target.setAttribute('title', '');
      observer.observe(target, { attributes: true, attributeFilter: ['title'] });
      timer = setTimeout(show, OPEN_DELAY);
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const target = (event.target as Element | null)?.closest?.<HTMLElement>('[title]') ?? null;
      if (target !== element) {
        if (target) enter(target);
        else leave();
      }
    };
    const hide = () => {
      clearTimeout(timer);
      setOpen(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', onPointerOver);
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      leave();
      document.removeEventListener('pointerover', onPointerOver);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!open || !bubble) return;
    placeTooltip(bubble, open.anchor);
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div ref={bubbleRef} role="tooltip" className="app-tooltip">
      {open.text}
    </div>,
    document.body
  );
}

import { type ReactNode, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSetupBar } from './SetupBar';

interface SetupSectionProps {
  title: string;
  /** One line that says what is currently chosen. */
  summary: string;
  /** Extra buttons, shown while the section is open. */
  actions?: ReactNode;
  dataTour?: string;
  children: ReactNode;
}

/**
 * A part of the sim setup that is usually left alone. Inside a SetupBar it is a button whose content
 * opens below the bar, and elsewhere a card that stays one line tall until it is edited.
 * The content loads when first opened, then stays so nothing entered is lost when it closes.
 */
export default function SetupSection({
  title,
  summary,
  actions,
  dataTour,
  children,
}: SetupSectionProps) {
  const contentId = useId();
  const name = title.toLowerCase();
  const bar = useSetupBar();
  const [openAlone, setOpenAlone] = useState(false);
  const [wasOpened, setWasOpened] = useState(false);
  const open = bar ? bar.openTitle === title : openAlone;
  if (open && !wasOpened) setWasOpened(true);
  const content = open || wasOpened ? children : null;

  if (bar) {
    return (
      <>
        <button
          type="button"
          onClick={() => bar.toggle(title)}
          data-tour={dataTour}
          aria-expanded={open}
          aria-controls={contentId}
          className={`focus-visible:ring-gold/60 flex min-w-0 flex-1 basis-36 flex-col items-stretch justify-start rounded-lg border px-2.5 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none ${
            open
              ? 'border-gold/40 bg-gold/[0.08]'
              : 'border-border bg-surface-2 hover:bg-surface-3 hover:border-zinc-500'
          }`}
        >
          <span className="flex items-start justify-between gap-1 text-xs text-zinc-300">
            {title}
            <ChevronDown
              aria-hidden
              strokeWidth={2}
              className={`h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none ${
                open ? 'text-gold rotate-180' : 'text-zinc-400'
              }`}
            />
          </span>
          <span className="mt-0.5 block text-sm font-semibold text-zinc-100">{summary}</span>
        </button>
        <div
          id={contentId}
          data-tour={dataTour ? `${dataTour}-content` : undefined}
          hidden={!open}
          className="border-border order-1 -mx-4 mt-1 w-[calc(100%+2rem)] border-t px-5 pt-5 pb-2"
        >
          {content}
          {actions ? <div className="mt-4 flex gap-2">{actions}</div> : null}
        </div>
      </>
    );
  }
  return (
    <section data-tour={dataTour} className="card px-5 py-3">
      <div className="flex min-h-8 items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-4">
          <h2 className="section-title">{title}</h2>
          <p className="text-sm text-zinc-300">{summary}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {open ? actions : null}
          <button
            type="button"
            onClick={() => setOpenAlone(!open)}
            data-tour={dataTour ? `${dataTour}-toggle` : undefined}
            aria-expanded={open}
            aria-controls={contentId}
            aria-label={open ? `Done editing ${name}` : `Edit ${name}`}
            className="btn-sm"
          >
            {open ? 'Done' : 'Edit'}
          </button>
        </div>
      </div>
      <div
        id={contentId}
        data-tour={dataTour ? `${dataTour}-content` : undefined}
        hidden={!open}
        className="border-border/70 mt-3 border-t pt-4 pb-2"
      >
        {content}
      </div>
    </section>
  );
}

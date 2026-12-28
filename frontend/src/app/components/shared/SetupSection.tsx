import { type ReactNode, useId } from 'react';

interface SetupSectionProps {
  title: string;
  /** One line that says what is currently chosen. */
  summary: string;
  open: boolean;
  onToggle: () => void;
  /** Extra buttons, shown while the section is open. */
  actions?: ReactNode;
  dataTour?: string;
  children: ReactNode;
}

/**
 * A part of the sim setup that is usually left alone. It stays one line tall until it is edited.
 * The content stays mounted so nothing entered is lost when the section closes.
 */
export default function SetupSection({
  title,
  summary,
  open,
  onToggle,
  actions,
  dataTour,
  children,
}: SetupSectionProps) {
  const contentId = useId();
  const name = title.toLowerCase();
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
            onClick={onToggle}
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
        {children}
      </div>
    </section>
  );
}

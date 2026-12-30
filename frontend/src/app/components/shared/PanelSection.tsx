import { useId, type ReactNode } from 'react';

/** A titled group inside a card. Groups are separated by space, not by their own boxes. */
export default function PanelSection({
  title,
  children,
  className = '',
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={className}>
      <h3 id={id} className="section-title mb-2">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-1.5 text-sm">
      <span className="shrink-0 text-zinc-300">{label}</span>
      <span className="min-w-0 text-right font-semibold text-white tabular-nums">{value}</span>
    </div>
  );
}

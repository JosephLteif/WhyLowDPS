import { AlertTriangle } from 'lucide-react';

/** Says when a sim ran without some of the season's extra trait choices, and what to do. */
export default function ExpansionTraitWarning({ warning }: { warning?: unknown }) {
  if (!warning || typeof warning !== 'object') return null;
  const { kind, name, skipped_comparisons } = warning as Record<string, unknown>;
  const system = typeof name === 'string' && name.trim() ? name.trim() : 'Expansion traits';
  const skipped = typeof skipped_comparisons === 'number' ? skipped_comparisons : 0;

  let title: string;
  let detail: string;
  if (kind === 'removed') {
    title = `This sim ran without ${system}`;
    detail = 'It is no longer in the game data. Export your character again to clear this message.';
  } else if (kind === 'unknown_choices') {
    title = `Some ${system} choices were left out`;
    detail =
      'The game data does not have them. Sync the game data, then export your character again.';
  } else if (kind === 'unsupported_choices') {
    title = `Some ${system} choices were left out`;
    detail = 'Your SimC version does not know them. Updating SimC usually fixes this.';
  } else if (kind === 'unsupported_by_simc') {
    title = `This sim ran without ${system}`;
    detail =
      'Your SimC version could not use your choices. Your real DPS is probably higher. Updating SimC usually fixes this.';
  } else {
    return null;
  }

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3"
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <div className="space-y-1 text-sm text-zinc-200">
        <p className="font-semibold text-amber-300">{title}</p>
        <p>{detail}</p>
        {skipped > 0 && (
          <p>
            {skipped === 1
              ? '1 combination could not be compared, so it is not in the list.'
              : `${skipped} combinations could not be compared, so they are not in the list.`}
          </p>
        )}
      </div>
    </div>
  );
}

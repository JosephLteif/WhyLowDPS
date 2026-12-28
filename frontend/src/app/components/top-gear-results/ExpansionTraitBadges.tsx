import { readUsedTraits } from '../../lib/expansion-traits';
import WowIcon from '../shared/WowIcon';

/** The trait choices a result was simulated with. Changed ones stand out. */
export default function ExpansionTraitBadges({ traits }: { traits?: unknown }) {
  const used = readUsedTraits(traits);
  if (!used) return null;
  return (
    <ul
      aria-label={used.name || 'Trait choices'}
      className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5"
    >
      {used.choices.map((choice, index) => (
        <li
          key={`${index}:${choice.name}`}
          className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-xs ${
            choice.changed
              ? 'border-gold/25 bg-gold/[0.07] text-gold/90'
              : 'border-border text-zinc-400'
          }`}
        >
          <WowIcon icon={choice.icon} className="h-3.5 w-3.5 rounded-[2px]" />
          {choice.name}
          {choice.changed && <span className="sr-only"> (changed)</span>}
        </li>
      ))}
    </ul>
  );
}

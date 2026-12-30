import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import InstanceImage from '../components/shared/InstanceImage';
import { getInstanceImageSources } from '../lib/instance-artwork';
import type { Instance } from './types';

interface DungeonGridProps {
  value?: string;
  onChange?: (value: string) => void;
  multi?: boolean;
  selectedValues?: Set<string>;
  allSelected?: boolean;
  onToggleValue?: (value: string) => void;
  onToggleAll?: () => void;
  instances: Instance[];
  allKey: string;
  allLabel: string;
}

function ImageLayer({ sources }: { sources: string[] }) {
  return (
    <InstanceImage sources={sources} className="absolute inset-0 h-full w-full object-cover" />
  );
}

const GRID_CLASS = 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4';

/** Holds the place of the grid until the instances are known. */
export function DungeonGridPlaceholder() {
  return (
    <div aria-hidden className={GRID_CLASS}>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="bg-surface-2 aspect-[16/9] rounded-lg" />
      ))}
    </div>
  );
}

function MissingImageFallback() {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black p-3">
      <img
        src="/wow-logo.png"
        alt=""
        className="h-[72%] max-h-36 w-[72%] max-w-36 -translate-y-2 object-contain opacity-95"
      />
    </div>
  );
}

function Tile({
  label,
  selected,
  onClick,
  children,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="group focus-visible:ring-gold/60 focus-visible:ring-offset-bg relative flex aspect-[16/9] items-end rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      {/* When selected, sits just inside the outline so no picture shows past its corners. */}
      <div
        className={`absolute overflow-hidden bg-black ${
          selected ? 'inset-px rounded-[7px]' : 'inset-0 rounded-lg'
        }`}
      >
        <MissingImageFallback />
        {/* Runs 1px past the tile, so uneven widths never leave a gap at the edge. */}
        <div className={`absolute ${selected ? '-inset-0.5' : '-inset-px'}`}>{children}</div>
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent" />
      </div>
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 rounded-lg transition-colors duration-150 ${
          selected ? 'border-gold border-2' : 'group-hover:border-gold/50 border border-white/15'
        }`}
      />
      {selected && (
        <span className="bg-gold absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full text-black shadow-md">
          <Check className="h-3.5 w-3.5" strokeWidth={3.5} aria-hidden />
        </span>
      )}
      <p className="relative w-full px-3 pt-1 pb-3 text-base leading-snug font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
        {label}
      </p>
    </button>
  );
}

export default function DungeonGrid({
  value,
  onChange,
  multi = false,
  selectedValues,
  allSelected = false,
  onToggleValue,
  onToggleAll,
  instances,
  allKey,
  allLabel,
}: DungeonGridProps) {
  const isTileActive = (key: string) =>
    multi ? (selectedValues?.has(key) ?? false) : value === key;
  const isAllActive = multi ? allSelected : value === allKey;

  const allTileImages = instances
    .filter((inst) => inst.id !== 1312 && inst.name !== 'World Bosses')
    .map((inst) => ({ inst, sources: getInstanceImageSources(inst) }))
    .filter((x) => x.sources.length > 0)
    .slice(0, 4);

  return (
    <div data-tour="drop-finder-selection" className={GRID_CLASS}>
      <Tile
        label={allLabel}
        selected={isAllActive}
        onClick={() => {
          if (multi) onToggleAll?.();
          else onChange?.(allKey);
        }}
      >
        {allTileImages.map(({ inst, sources }, index) => (
          <div
            key={inst.id}
            className="absolute inset-y-0 overflow-hidden"
            style={{
              left: `${(index * 100) / allTileImages.length}%`,
              // Overlap slightly so rounding never leaves a gap between slices.
              width: `calc(${100 / allTileImages.length}% + 2px)`,
            }}
          >
            <ImageLayer sources={sources} />
          </div>
        ))}
      </Tile>

      {instances.map((inst) => (
        <Tile
          key={inst.id}
          label={inst.name}
          selected={isTileActive(String(inst.id))}
          onClick={() => {
            if (multi) onToggleValue?.(String(inst.id));
            else onChange?.(String(inst.id));
          }}
        >
          <ImageLayer sources={getInstanceImageSources(inst)} />
        </Tile>
      ))}
    </div>
  );
}

import { GROUP_DPS } from '../lib/dps-metric';
import { DEFAULT_ROTATION, findRotation } from '../lib/rotation';
import { useDpsMetric } from './DpsMetricContext';

function formatNumber(value: unknown): string | null {
  return typeof value === 'number' && value > 0 ? Math.round(value).toLocaleString() : null;
}

/** Says what is unusual about the numbers in a result, so they are not misread. */
export default function ResultNotes({ result }: { result: Record<string, unknown> }) {
  const rotation = findRotation(result.rotation);
  const missing = findRotation(result.rotation_unsupported);
  const isMissing = missing.value !== DEFAULT_ROTATION;
  const usesGroupDps = useDpsMetric() === GROUP_DPS;
  const groupDps = formatNumber(result.group_dps);
  const ownDps = formatNumber(result.own_dps);
  const usesRotation = rotation.value !== DEFAULT_ROTATION;
  if (!usesRotation && !isMissing && !usesGroupDps && !groupDps) return null;

  return (
    <div className="border-border bg-surface-2 space-y-1 rounded-lg border px-4 py-3 text-sm text-zinc-300">
      {isMissing && (
        <p role="alert" className="text-amber-200">
          <span className="font-semibold">Your SimC version cannot play {missing.label}.</span> This
          result uses {usesRotation ? rotation.label : 'the best rotation'} instead.
        </p>
      )}
      {usesRotation && (
        <p>
          <span className="font-semibold text-zinc-100">Rotation: {rotation.label}.</span> The best
          rotation usually gives more DPS.
        </p>
      )}
      {usesGroupDps && (
        <p>
          <span className="font-semibold text-zinc-100">Ranked by Group DPS.</span> This counts your
          damage and that of the allies SimC adds, because Augmentation mostly makes others
          stronger.
          {ownDps && ` Your own damage with current gear is ${ownDps} DPS.`}
        </p>
      )}
      {groupDps && (
        <p>
          <span className="font-semibold text-zinc-100">Group DPS: {groupDps}.</span> This adds the
          damage of the allies SimC simulates with you.
        </p>
      )}
    </div>
  );
}

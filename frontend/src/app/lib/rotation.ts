import { parseCharacterInfo } from '@/lib/simc-parser';
import { RolePool, specToRole } from './spec-role';
import { SPEC_ID_TO_NAME } from './types';

export interface RotationOption {
  /** Sent to the backend. Empty means SimC's own rotation. */
  value: string;
  label: string;
  description: string;
}

export const DEFAULT_ROTATION = '';

export const ROTATION_OPTIONS: RotationOption[] = [
  {
    value: DEFAULT_ROTATION,
    label: 'Best rotation',
    description: 'Plays the best known rotation, like a skilled player.',
  },
  {
    value: 'assisted_combat',
    label: 'Assisted Combat',
    description: 'Follows the button the game highlights for you.',
  },
  {
    value: 'one_button',
    label: 'One Button',
    description: 'Presses only the one-button key, which is slower between casts.',
  },
];

/** Healer spec names. No other spec shares them, so the class is not needed. */
const HEALER_SPECS = new Set(
  Object.entries(SPEC_ID_TO_NAME)
    .filter(([id]) => specToRole(Number(id)) === RolePool.Healer)
    .map(([, name]) => name)
);

export function findRotation(value: unknown): RotationOption {
  return ROTATION_OPTIONS.find((option) => option.value === value) ?? ROTATION_OPTIONS[0];
}

/** SimC cannot play most healers with the game's rotation helpers. */
export function supportsRotationChoice(simcInput: string): boolean {
  const info = parseCharacterInfo(simcInput);
  return info?.kind !== 'character' || !HEALER_SPECS.has(info.spec.toLowerCase());
}

/** The value to send: a saved choice counts only when it is known and fits the character. */
export function effectiveRotation(value: unknown, simcInput: string): string {
  return supportsRotationChoice(simcInput) ? findRotation(value).value : DEFAULT_ROTATION;
}

import { getFightStyleParamRules } from './fight-style';
import { pluralize } from './result-summary';

/** `HecticAddCleave` -> `Hectic Add Cleave`. */
function fightStyleName(fightStyle: string): string {
  return fightStyle.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function summarizeFight({
  fightStyle,
  fightLength,
  targetCount,
  scenarios = 0,
}: {
  fightStyle: string;
  fightLength: number;
  targetCount: number;
  scenarios?: number;
}): string {
  // With scenarios added, the sim runs those and ignores the settings below them.
  if (scenarios > 0) return pluralize(scenarios, 'scenario');
  const rules = getFightStyleParamRules(fightStyle);
  const parts = [fightStyleName(fightStyle)];
  if (rules.usesFightLength) {
    parts.push(`${Math.floor(fightLength / 60)}:${String(fightLength % 60).padStart(2, '0')}`);
  }
  if (rules.usesTargetCount) parts.push(pluralize(targetCount, 'boss', 'bosses'));
  return parts.join(', ');
}

export function summarizeConsumables(consumables: number, raidBuffs: number): string {
  const consumableText = consumables > 0 ? pluralize(consumables, 'consumable') : 'No consumables';
  const buffText = raidBuffs > 0 ? pluralize(raidBuffs, 'raid buff') : 'no raid buffs';
  return `${consumableText}, ${buffText}`;
}

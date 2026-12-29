import type { SimContextType } from '../components/SimContext';
import type { FightScenario } from './types';
import { parseCharacterInfo } from '../../lib/simc-parser';
import {
  APP_DEFAULTS_REGISTRY,
  type AppDefaultKey,
  type AppDefaultValues,
} from './default-options';
import { DEFAULT_ROTATION, findRotation } from './rotation';
import { createUuid } from './uuid';

/** Values of one setup, by field key. May hold keys this version does not know. */
export type SetupValues = Record<string, unknown>;

export type ConsumableFamily = 'flasks' | 'foods' | 'potions' | 'augments' | 'tempEnchants';

/** What is available right now. A setup may come from an older season, so it is checked on apply. */
export interface SetupEnv {
  defaults: AppDefaultValues;
  /** Valid tokens per list. `null` when the list could not be loaded, so nothing can be ruled out. */
  consumables: Record<ConsumableFamily, string[] | null>;
  /** The pasted export is itself a dungeon route. */
  exportHasRoute: boolean;
  maxScenarios: number;
}

interface CheckEnv extends SetupEnv {
  hasRoute: boolean;
}

export interface SetupField {
  key: string;
  label: string;
  /** Text that SimC will run. An import that has any is shown with a warning. */
  simcText?: boolean;
  read: (ctx: SimContextType) => unknown;
  write: (ctx: SimContextType, value: unknown) => void;
  /** Checks type and size of a stored value. `undefined` when it cannot be used. */
  validate: (raw: unknown) => unknown;
  /** Used when the setup has no usable value. */
  fallback: (env: SetupEnv) => unknown;
  /** Checks a valid value against what is available now. */
  resolve?: (value: unknown, env: CheckEnv) => { value: unknown; notice?: string };
}

type KeysWithSetter<T> = {
  [K in keyof SimContextType & string]: SimContextType[K] extends T
    ? `set${Capitalize<K>}` extends keyof SimContextType
      ? K
      : never
    : never;
}[keyof SimContextType & string];

export const MAX_SIMC_TEXT_LENGTH = 100_000;
const MAX_SCENARIOS_READ = 50;
const TOKEN_PATTERN = /^[A-Za-z0-9_.:/+-]{0,120}$/;

function access(key: string): Pick<SetupField, 'key' | 'read' | 'write'> {
  const setter = `set${key.charAt(0).toUpperCase()}${key.slice(1)}` as keyof SimContextType;
  return {
    key,
    read: (ctx) => ctx[key as keyof SimContextType],
    write: (ctx, value) => (ctx[setter] as (v: unknown) => void)(value),
  };
}

function isToken(raw: unknown): raw is string {
  return typeof raw === 'string' && TOKEN_PATTERN.test(raw);
}

function flag(
  key: KeysWithSetter<boolean>,
  label: string,
  fallback: AppDefaultKey | boolean
): SetupField {
  return {
    ...access(key),
    label,
    validate: (raw) => (typeof raw === 'boolean' ? raw : undefined),
    fallback: (env) => (typeof fallback === 'boolean' ? fallback : env.defaults[fallback]),
  };
}

function count(
  key: KeysWithSetter<number>,
  label: string,
  defaultKey: 'fight.fightLength' | 'fight.targetCount'
): SetupField {
  return {
    ...access(key),
    label,
    validate: (raw) => validCount(raw, defaultKey),
    fallback: (env) => env.defaults[defaultKey],
  };
}

function validCount(
  raw: unknown,
  defaultKey: 'fight.fightLength' | 'fight.targetCount'
): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const { min, max } = APP_DEFAULTS_REGISTRY[defaultKey];
  return Math.min(max, Math.max(min, Math.round(raw)));
}

/** A setting that is one of a fixed list of words. */
function choice(
  key: KeysWithSetter<string>,
  label: string,
  options: readonly string[],
  fallback: string
): SetupField {
  return {
    ...access(key),
    label,
    validate: (raw) => (isToken(raw) ? raw : undefined),
    fallback: () => fallback,
    resolve: (value) =>
      options.includes(value as string)
        ? { value }
        : { value: fallback, notice: unavailable(label, value as string, fallback) },
  };
}

function consumable(
  key: KeysWithSetter<string>,
  label: string,
  family: ConsumableFamily,
  defaultKey: AppDefaultKey
): SetupField {
  return {
    ...access(key),
    label,
    validate: (raw) => (isToken(raw) ? raw : undefined),
    fallback: (env) => env.defaults[defaultKey],
    resolve: (value, env) => {
      const known = env.consumables[family];
      // An empty or missing list means we cannot tell, so the saved value stays.
      if (!value || !known?.length || known.includes(value as string)) return { value };
      const standard = env.defaults[defaultKey] as string;
      const next = known.includes(standard) ? standard : '';
      return { value: next, notice: unavailable(label, value as string, next) };
    },
  };
}

function simcText(key: KeysWithSetter<string>, label: string): SetupField {
  return {
    ...access(key),
    label,
    simcText: true,
    validate: (raw) =>
      typeof raw === 'string' && raw.length <= MAX_SIMC_TEXT_LENGTH ? raw : undefined,
    fallback: () => '',
  };
}

/** `flask_of_the_magisters_2` -> `Flask Of The Magisters`, `HeavyMovement` -> `Heavy Movement`. */
function readableToken(token: string): string {
  return token
    .replace(/^.*:/, '')
    .replace(/_[1-3]$/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(^|\s)([a-z])/g, (match) => match.toUpperCase());
}

function unavailable(label: string, saved: string, next: string): string {
  const replacement = next ? readableToken(next) : 'none';
  return `${label}: ${readableToken(saved)} is no longer available. Using the default (${replacement}).`;
}

const rotationField: SetupField = {
  ...access('rotation'),
  label: 'Rotation',
  validate: (raw) => (raw === DEFAULT_ROTATION || isToken(raw) ? raw : undefined),
  fallback: () => DEFAULT_ROTATION,
  resolve: (value) => {
    const { value: known, label } = findRotation(value);
    return known === value
      ? { value }
      : {
          value: known,
          notice: `Rotation: ${readableToken(value as string)} is no longer available. Using ${label}.`,
        };
  },
};

const ROUTE_STYLE = 'DungeonRoute';
const fightStyles: readonly string[] = APP_DEFAULTS_REGISTRY['fight.fightStyle'].options.map(
  (option) => option.value
);

function defaultFightStyle(env: SetupEnv): string {
  const style = env.defaults['fight.fightStyle'];
  return style === ROUTE_STYLE ? 'Patchwerk' : style;
}

const fightStyleField: SetupField = {
  ...access('fightStyle'),
  label: 'Fight style',
  validate: (raw) => (isToken(raw) && raw ? raw : undefined),
  fallback: defaultFightStyle,
  resolve: (value, env) => {
    // The Fight section always uses this style while a route is loaded.
    if (env.hasRoute) {
      return value === ROUTE_STYLE
        ? { value }
        : {
            value: ROUTE_STYLE,
            notice: 'A dungeon route is in use, so the fight style is Dungeon Route.',
          };
    }
    const next = defaultFightStyle(env);
    if (value === ROUTE_STYLE) {
      return {
        value: next,
        notice: `This setup has no dungeon route to run. Using ${readableToken(next)}.`,
      };
    }
    if (fightStyles.includes(value as string)) return { value };
    return { value: next, notice: unavailable('Fight style', value as string, next) };
  },
};

type SavedScenario = Omit<FightScenario, 'id'>;

function validScenario(raw: unknown): SavedScenario | undefined {
  if (!isRecord(raw) || !isToken(raw.fightStyle) || !raw.fightStyle) return undefined;
  const targetCount = validCount(raw.targetCount, 'fight.targetCount');
  const fightLength = validCount(raw.fightLength, 'fight.fightLength');
  if (targetCount === undefined || fightLength === undefined) return undefined;
  return { fightStyle: raw.fightStyle, targetCount, fightLength };
}

const scenariosField: SetupField = {
  key: 'scenarios',
  label: 'Scenarios',
  read: (ctx) =>
    ctx.scenarios.map(({ fightStyle, targetCount, fightLength }) => ({
      fightStyle,
      targetCount,
      fightLength,
    })),
  write: (ctx, value) =>
    ctx.setScenarios(
      (value as SavedScenario[]).map((scenario) => ({ ...scenario, id: createUuid() }))
    ),
  validate: (raw) =>
    Array.isArray(raw)
      ? raw
          .slice(0, MAX_SCENARIOS_READ)
          .map(validScenario)
          .filter((scenario) => scenario !== undefined)
      : undefined,
  fallback: () => [],
  resolve: (value, env) => {
    const saved = value as SavedScenario[];
    const usable = saved.filter(({ fightStyle }) =>
      fightStyle === ROUTE_STYLE ? env.hasRoute : fightStyles.includes(fightStyle)
    );
    const kept = usable.slice(0, env.maxScenarios);
    const notices: string[] = [];
    if (usable.length < saved.length) {
      const styles = saved
        .filter((scenario) => !usable.includes(scenario))
        .map((scenario) => readableToken(scenario.fightStyle));
      notices.push(
        `Scenarios with a fight style that cannot be used now were left out: ${[...new Set(styles)].join(', ')}.`
      );
    }
    if (kept.length < usable.length) {
      notices.push(
        env.maxScenarios > 0
          ? `This server runs at most ${env.maxScenarios} at once, so the last ones were left out.`
          : 'Scenarios are turned off on this server, so they were left out.'
      );
    }
    return { value: kept, notice: notices.join(' ') || undefined };
  },
};

/**
 * Every setting a setup saves. To add one that has `name` and `setName` in SimContext, add one line:
 *   choice('rotationMode', 'Rotation', ['default', 'assisted'], 'default'),
 * Use flag() for on/off, choice() for a fixed list of words, consumable() for a synced list and
 * simcText() for anything SimC runs as text. Older setups without the field use its fallback, so the
 * format version does not change. Keep `key` stable: it is what is saved.
 */
export const SETUP_FIELDS: readonly SetupField[] = [
  fightStyleField,
  count('targetCount', 'Number of bosses', 'fight.targetCount'),
  count('fightLength', 'Fight length', 'fight.fightLength'),
  scenariosField,
  flag('raidBuffBloodlust', 'Bloodlust/Heroism', 'raid.bloodlust'),
  flag('raidBuffArcaneIntellect', 'Arcane Intellect', 'raid.arcaneIntellect'),
  flag('raidBuffPowerWordFortitude', 'Power Word: Fortitude', 'raid.powerWordFortitude'),
  flag('raidBuffMarkOfTheWild', 'Mark of the Wild', 'raid.markOfTheWild'),
  flag('raidBuffBattleShout', 'Battle Shout', 'raid.battleShout'),
  flag('raidBuffHuntersMark', "Hunter's Mark", 'raid.huntersMark'),
  flag('raidBuffBleeding', 'Bleeding', 'raid.bleeding'),
  flag('externalBuffMysticTouch', 'Mystic Touch', 'raid.mysticTouch'),
  flag('externalBuffChaosBrand', 'Chaos Brand', 'raid.chaosBrand'),
  flag('externalBuffSkyfury', 'Skyfury', 'raid.skyfury'),
  flag('externalBuffPowerInfusion', 'Power Infusion', 'raid.powerInfusion'),
  flag('externalBuffBlessingOfBronze', 'Blessing of Bronze', false),
  flag('externalBuffAugmentation', 'Augmentation Evoker', false),
  consumable('consumableFlask', 'Flask', 'flasks', 'consumable.flask'),
  consumable('consumableFood', 'Food', 'foods', 'consumable.food'),
  consumable('consumablePotion', 'Potion', 'potions', 'consumable.potion'),
  consumable('consumableAugmentation', 'Rune', 'augments', 'consumable.augmentation'),
  consumable(
    'consumableTemporaryEnchant',
    'Weapon enchant',
    'tempEnchants',
    'consumable.temporaryEnchant'
  ),
  flag('includeTimeline', 'Timeline', true),
  choice('simcChannel', 'SimC version', ['bundled', 'nightly'], 'bundled'),
  rotationField,
  simcText('customApl', 'Custom APL'),
  simcText('simcHeader', 'Header'),
  simcText('simcBasePlayer', 'Base player'),
  simcText('simcRaidActors', 'Raid actors'),
  simcText('simcPostCombos', 'Post combos'),
  // A loaded dungeon route lives here as text. The setup keeps its own copy, so it still works after
  // the saved route is deleted.
  simcText('simcFooter', 'Footer or dungeon route'),
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isDungeonRoute(text: string): boolean {
  return parseCharacterInfo(text)?.kind === 'dungeon';
}

/** The settings in use right now. */
export function readCurrentValues(ctx: SimContextType): SetupValues {
  return Object.fromEntries(SETUP_FIELDS.map((field) => [field.key, field.read(ctx)]));
}

export function writeValues(ctx: SimContextType, values: SetupValues): void {
  for (const field of SETUP_FIELDS) field.write(ctx, values[field.key]);
}

/** Labels of current settings that are too large to save. */
export function unsavableLabels(values: SetupValues): string[] {
  return SETUP_FIELDS.filter((field) => field.validate(values[field.key]) === undefined).map(
    (field) => field.label
  );
}

/** Fights and SimC text that the setup has and the current settings do not. */
export function emptiedLabels(saved: SetupValues, current: SetupValues): string[] {
  const isFilled = (value: unknown) =>
    typeof value === 'string' ? value.trim() !== '' : Array.isArray(value) && value.length > 0;
  return SETUP_FIELDS.filter((field) => field.simcText || field.key === scenariosField.key)
    .filter((field) => isFilled(saved[field.key]) && !isFilled(current[field.key]))
    .map((field) => field.label);
}

/** Turns a saved setup into settings that work now, and says in plain words what was replaced. */
export function resolveSetup(
  saved: SetupValues,
  env: SetupEnv
): { values: SetupValues; notices: string[] } {
  const footer = typeof saved.simcFooter === 'string' ? saved.simcFooter : '';
  const checkEnv: CheckEnv = { ...env, hasRoute: env.exportHasRoute || isDungeonRoute(footer) };
  const values: SetupValues = {};
  const notices: string[] = [];
  for (const field of SETUP_FIELDS) {
    const raw = saved[field.key];
    let value = field.validate(raw);
    if (value === undefined) {
      if (raw !== undefined) {
        notices.push(`${field.label} could not be read. Using the default.`);
      }
      value = field.fallback(env);
    }
    const resolved = field.resolve?.(value, checkEnv) ?? { value };
    values[field.key] = resolved.value;
    // Only mention a replaced value if the setup really had one.
    if (resolved.notice && raw !== undefined) notices.push(resolved.notice);
  }
  return { values, notices };
}

export function sameValues(a: SetupValues, b: SetupValues): boolean {
  return SETUP_FIELDS.every(
    (field) => JSON.stringify(a[field.key]) === JSON.stringify(b[field.key])
  );
}

/** The non-empty SimC text in a setup. */
export function setupSimcText(values: SetupValues): { key: string; label: string; text: string }[] {
  return SETUP_FIELDS.filter((field) => field.simcText)
    .map((field) => ({ key: field.key, label: field.label, text: values[field.key] }))
    .filter(
      (entry): entry is { key: string; label: string; text: string } =>
        typeof entry.text === 'string' && entry.text.trim() !== ''
    );
}

const LOWERCASE_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'for',
  'from',
  'in',
  'of',
  'on',
  'the',
  'to',
]);

/** SimC's short endings, written out for people. */
const ENDINGS: Record<string, string> = {
  mh: 'main hand',
  oh: 'off hand',
  st: 'single target',
  aoe: 'AoE',
  dot: 'over time',
};

/** Turns a SimC action name such as `army_of_the_damned` into "Army of the Damned". */
export function abilityDisplayName(token: string): string {
  const words = token.split(/[_\s]+/).filter(Boolean);
  const ending = words.length > 1 ? ENDINGS[words[words.length - 1].toLowerCase()] : undefined;
  const name = (ending ? words.slice(0, -1) : words)
    .map((word, index) =>
      index > 0 && LOWERCASE_WORDS.has(word.toLowerCase())
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
  return ending ? `${name} (${ending})` : name;
}

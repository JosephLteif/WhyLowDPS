import { describe, expect, it } from 'vitest';
import { accountHome, defaultSearchRealm, defaultSearchRegion } from './character-search-defaults';

const euRealms = [
  { slug: 'aegwynn', name: 'Aegwynn' },
  { slug: 'argent-dawn', name: 'Argent Dawn' },
  { slug: 'kazzak', name: 'Kazzak' },
];
const account = [
  { region: 'us', realm: 'illidan', level: 12 },
  { region: 'eu', realm: 'kazzak', level: 90 },
  { region: 'eu', realm: 'kazzak', level: 90 },
  { region: 'eu', realm: 'aegwynn', level: 90 },
];

describe('character search defaults', () => {
  it('takes the account region from the highest-level characters, not the first one', () => {
    expect(accountHome(account)).toEqual({ region: 'eu', realm: 'kazzak' });
    expect(defaultSearchRegion(null, account)).toBe('eu');
  });

  it('prefers the last active character over the account', () => {
    const last = { region: 'US', realm: 'illidan' };
    expect(defaultSearchRegion(last, account)).toBe('us');
  });

  it.each(['argent-dawn', 'Argent Dawn', 'argent_dawn', 'argentdawn'])(
    'finds the last realm when it is stored as %s',
    (realm) => {
      expect(defaultSearchRealm('eu', euRealms, { region: 'eu', realm }, account)).toBe(
        'argent-dawn'
      );
    }
  );

  it('uses the account realm when the last character is in another region', () => {
    expect(defaultSearchRealm('eu', euRealms, { region: 'us', realm: 'aegwynn' }, account)).toBe(
      'kazzak'
    );
  });

  it('falls back to US and the first realm when nothing is known', () => {
    expect(defaultSearchRegion(null, [])).toBe('us');
    expect(defaultSearchRealm('eu', euRealms, null, [])).toBe('aegwynn');
    expect(defaultSearchRealm('eu', [], null, [])).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { specTalentArtUrl } from './spec-artwork';

describe('specTalentArtUrl', () => {
  it('uses the game file name, without spaces', () => {
    expect(specTalentArtUrl('Death Knight', 'Unholy')).toMatch(
      /\/talents-background-deathknight-unholy\.webp$/
    );
    expect(specTalentArtUrl('Hunter', 'Beast Mastery')).toMatch(
      /\/talents-background-hunter-beastmastery\.webp$/
    );
  });
});

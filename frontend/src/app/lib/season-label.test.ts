import { describe, expect, it } from 'vitest';
import { displaySeasonName } from './season-label';

describe('displaySeasonName', () => {
  it('uses the name in brackets when there is one', () => {
    expect(displaySeasonName('Mythic+ Dungeons (Midnight Season 1)')).toBe('Midnight Season 1');
  });
  it('never shows a placeholder from the server', () => {
    expect(displaySeasonName('Unknown Season')).toBe('Current season');
    expect(displaySeasonName('')).toBe('Current season');
  });
});

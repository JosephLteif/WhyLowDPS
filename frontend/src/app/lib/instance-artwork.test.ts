import { describe, expect, it } from 'vitest';
import {
  blizzardZoneArtUrl,
  getInstanceImageSources,
  instanceImageStyle,
} from './instance-artwork';
import { wowInstances } from './wow-season-content';

describe('instance artwork', () => {
  it('finds art for a dungeon that is not in the bundled list', () => {
    expect(
      getInstanceImageSources({
        id: 999999,
        name: 'Altar of Fangs',
        image_button: 'ui-ej-dungeonbutton-dungeonaltaroffangs',
      })
    ).toEqual([
      'https://render.worldofwarcraft.com/us/zones/altar-of-fangs-small.jpg',
      'https://www.raidbots.com/static/images/EncounterJournal/orig/ui-ej-dungeonbutton-dungeonaltaroffangs.png',
    ]);
  });

  it('builds the same address as every image in the bundled list', () => {
    const known = wowInstances.filter((instance) => instance.imageUrl);
    expect(known.length).toBeGreaterThan(0);
    for (const instance of known) {
      expect(blizzardZoneArtUrl(instance.name)).toBe(instance.imageUrl);
    }
  });

  it.each(['Khaz Algar', 'Dragon Isles'])('crops the framed lore art used for %s', (name) => {
    const loreArt = getInstanceImageSources({ id: 1278, name }).find((url) =>
      url.includes('/ui-ej-lorebg-')
    );
    expect(loreArt).toBeDefined();
    expect(instanceImageStyle(loreArt!)?.transform).toBe('scale(1.68)');
  });

  it('leaves other art uncropped', () => {
    expect(instanceImageStyle(blizzardZoneArtUrl('Sporefall'))).toBeUndefined();
  });

  it('gives the combined "All" tiles no art of their own', () => {
    expect(getInstanceImageSources({ id: -1, name: 'Mythic+ Dungeons' })).toEqual([]);
  });
});

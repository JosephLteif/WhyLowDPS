import type { CSSProperties } from 'react';
import { API_URL } from './api';
import { wowInstances } from './wow-season-content';
import type { Instance } from '../drop-finder/types';

const FALLBACK_INSTANCE_IMAGES: Record<string, string> = {
  'world bosses':
    'https://bnetcmsus-a.akamaihd.net/cms/content_entry_media/X0MQBJPBDS5J1781742460649.png',
  'the tidebound grotto':
    'https://bnetcmsus-a.akamaihd.net/cms/blog_header/7t/7TRTKV368HRY1785353626933.jpg',
  'the venomous abyss':
    'https://bnetcmsus-a.akamaihd.net/cms/content_entry_media/SSA6NR4LD1VX1785170429186.png',
  'khaz algar':
    'https://www.raidbots.com/static/images/EncounterJournal/orig/ui-ej-lorebg-khazalgar.png',
  'dragon isles':
    'https://www.raidbots.com/static/images/EncounterJournal/orig/ui-ej-lorebg-dragonislescontinent.png',
};

/** Journal lore art has a painted frame and empty space on the right, so zoom in past both. */
const LORE_ART_STYLE: CSSProperties = {
  objectPosition: '50% 26%',
  transform: 'scale(1.68)',
  transformOrigin: '21.7% 50%',
};

/** The parent element must hide overflow. */
export function instanceImageStyle(url: string): CSSProperties | undefined {
  return url.includes('/ui-ej-lorebg-') ? LORE_ART_STYLE : undefined;
}

function normalizeName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

/** Blizzard names its zone art after the instance, so new content is found without a list. */
export function blizzardZoneArtUrl(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .trim()
    .replace(/ /g, '-');
  return `https://render.worldofwarcraft.com/us/zones/${slug}-small.jpg`;
}

/** The in-game journal art. Its name comes with the synced game data. */
function journalArtUrl(imageButton: string): string {
  return `https://www.raidbots.com/static/images/EncounterJournal/orig/${encodeURIComponent(imageButton)}.png`;
}

function resolveAssetUrl(url: string): string {
  return url.startsWith('/') ? `${API_URL}${url}` : url;
}

export function getInstanceImageSources(
  instance: Pick<Instance, 'id' | 'name' | 'image_url' | 'image_button'>
): string[] {
  if (instance.id <= 0) return [];

  const apiImageUrl = instance.image_url ? resolveAssetUrl(instance.image_url) : undefined;
  const bundledImageUrl = wowInstances.find((candidate) => candidate.id === instance.id)?.imageUrl;
  const fallbackImageUrl = FALLBACK_INSTANCE_IMAGES[normalizeName(instance.name)];

  return [
    ...new Set(
      [
        apiImageUrl && !apiImageUrl.includes('/api/data/images/') ? apiImageUrl : undefined,
        // Before the bundled address, which does not exist for these.
        fallbackImageUrl,
        bundledImageUrl,
        blizzardZoneArtUrl(instance.name),
        instance.image_button ? journalArtUrl(instance.image_button) : undefined,
        apiImageUrl,
      ].filter((url): url is string => Boolean(url))
    ),
  ];
}

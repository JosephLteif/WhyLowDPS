/** The painting the game shows behind the talents of a spec. */
export function specTalentArtUrl(className: string, specName: string): string {
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');
  return `https://wow.zamimg.com/images/wow/TextureAtlas/live/talents-background-${slug(className)}-${slug(specName)}.webp`;
}

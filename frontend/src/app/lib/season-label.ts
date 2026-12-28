const PLACEHOLDER = /^unknown season$/i;

export function displaySeasonName(value: string | null | undefined): string {
  const name = String(value || '').trim();
  if (!name || PLACEHOLDER.test(name)) return 'Current season';
  return name.match(/\(([^)]+)\)\s*$/)?.[1]?.trim() || name;
}

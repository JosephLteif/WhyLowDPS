import { fetchJson } from './api';

const responses = new Map<string, { text: string; data: unknown }>();

/**
 * Always asks the server, and remembers the answer so a page can draw it at once on the next
 * visit. An unchanged answer keeps its object identity, so nothing that depends on it runs again.
 * Only for data that is the same for every account.
 */
export async function fetchRemembered<T>(url: string): Promise<T> {
  const data = await fetchJson<T>(url);
  const text = JSON.stringify(data) ?? '';
  const previous = responses.get(url);
  if (previous?.text === text) return previous.data as T;
  responses.set(url, { text, data });
  return data;
}

/** The last answer of `fetchRemembered` for this URL, if there was one since the app started. */
export function lastRemembered<T>(url: string): T | undefined {
  return responses.get(url)?.data as T | undefined;
}

export function clearRemembered(): void {
  responses.clear();
}

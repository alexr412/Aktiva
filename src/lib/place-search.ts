import { parseLocalSearchIntent, type SearchIntent } from './search-intent';

type SearchablePlace = { name?: unknown; address?: unknown };

/** Use the same tolerant text matching in the catalog and in the final visible list. */
export function normalizePlaceSearchText(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFKD').toLocaleLowerCase('de').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ')
    : '';
}

export function getPlaceSearchScore(place: SearchablePlace, query: string): number {
  const search = normalizePlaceSearchText(query);
  if (!search) return 0;
  const name = normalizePlaceSearchText(place.name);
  const compact = (value: string) => value.replace(/\s/g, '');
  const needle = compact(search), title = compact(name);
  if (title === needle) return 100;
  if (title.startsWith(needle)) return 90;
  if (title.includes(needle)) return 80;
  const words = search.split(' ');
  if (words.every(word => name.includes(word))) return 70;
  const address = normalizePlaceSearchText(place.address);
  // A city/street suffix may refine a name, but address-only matches must not outrank it.
  if (words.every(word => `${name} ${address}`.includes(word))) return words.some(word => name.includes(word)) ? 60 : 30;
  return 0;
}

export function sortPlaceSearchMatches<T extends SearchablePlace>(places: readonly T[], query: string): T[] {
  return [...places].sort((a, b) => getPlaceSearchScore(b, query) - getPlaceSearchScore(a, query));
}

interface SearchDependencies {
  catalogHasMatch: (query: string) => Promise<boolean>;
  interpret: (query: string) => Promise<SearchIntent>;
  signal?: AbortSignal;
}

/** Concrete venue names bypass model interpretation; explicit activity phrases keep category search. */
export async function resolvePlaceSearchIntent(query: string, deps: SearchDependencies): Promise<SearchIntent> {
  const checkCancelled = () => { if (deps.signal?.aborted) throw new DOMException('Search cancelled', 'AbortError'); };
  checkCancelled();
  const local = parseLocalSearchIntent(query);
  if (local && !local.filterByName) return local;
  let known = false;
  try { known = await deps.catalogHasMatch(query); } catch { /* Provider name search remains available. */ }
  checkCancelled();
  const plainName = !/[?!]/.test(query) && !/\b(kein\w*|nicht|ohne|not|without|except|ich|wir|möchte\w*|will|wollen|suche|suchen|finde|find|show|want|morgen|heute|today|tomorrow|kostenlos|gratis|offen|geöffnet|open|in|within|umkreis|radius|km|kilometer|meter)\b/i.test(query);
  if (known || local?.filterByName || plainName) {
    return { categories: [], filterByName: true, nameQuery: query.trim(), radiusKm: null, source: 'local' };
  }
  const result = await deps.interpret(query);
  checkCancelled();
  return result;
}

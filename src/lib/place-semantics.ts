export type FeedGroup = 'activity' | 'outing' | 'food' | 'other';
export type PlaceKind = { primaryCategory: string; subCategory: string; group: FeedGroup; de: string; en: string };
type Rule = PlaceKind & { prefixes: readonly string[] };
const rule = (prefixes: string[], primaryCategory: string, subCategory: string, group: FeedGroup, de: string, en: string): Rule =>
  ({ prefixes, primaryCategory, subCategory, group, de, en });

// Specific activities take precedence over supporting catering/park tags, regardless of provider order.
const rules: Rule[] = [
  rule(['entertainment.activity_park.climbing', 'sport.climbing', 'sport.bouldering'], 'sports', 'climbing', 'activity', 'Boulder- & Kletterhalle', 'Climbing venue'),
  rule(['entertainment.activity_park.trampoline'], 'entertainment', 'trampoline', 'activity', 'Trampolinpark', 'Trampoline park'),
  rule(['entertainment.bowling_alley', 'entertainment.bowling', 'bowling'], 'entertainment', 'bowling', 'activity', 'Bowlingbahn', 'Bowling alley'),
  rule(['entertainment.miniature_golf', 'entertainment.minigolf', 'minigolf'], 'entertainment', 'minigolf', 'activity', 'Minigolfanlage', 'Minigolf course'),
  rule(['entertainment.escape_game'], 'entertainment', 'escape_game', 'activity', 'Escape Room', 'Escape room'),
  rule(['entertainment.cinema', 'cinema'], 'entertainment', 'cinema', 'activity', 'Kino', 'Cinema'),
  rule(['entertainment.zoo'], 'nature', 'zoo', 'activity', 'Zoo', 'Zoo'),
  rule(['entertainment.aquarium'], 'entertainment', 'aquarium', 'activity', 'Aquarium', 'Aquarium'),
  rule(['entertainment.water_park', 'sport.swimming_pool', 'sport.swimming', 'leisure.swimming_pool', 'freibad', 'hallenbad', 'naturbad', 'swimming_pool'], 'sports', 'swimming_pool', 'activity', 'Schwimmbad', 'Swimming pool'),
  rule(['entertainment.theme_park'], 'entertainment', 'theme_park', 'activity', 'Freizeitpark', 'Theme park'),
  rule(['entertainment.amusement_arcade'], 'entertainment', 'arcade', 'activity', 'Arcade', 'Arcade'),
  rule(['entertainment.activity_park'], 'entertainment', 'activity_park', 'activity', 'Aktivitätspark', 'Activity park'),
  rule(['entertainment.planetarium'], 'entertainment', 'planetarium', 'activity', 'Planetarium', 'Planetarium'),
  rule(['leisure.spa', 'therme', 'sauna', 'spa'], 'wellness', 'spa', 'activity', 'Wellness & Spa', 'Wellness & spa'),
  rule(['sport.ice_rink'], 'sports', 'ice_rink', 'activity', 'Eisbahn', 'Ice rink'),
  rule(['sport.basketball'], 'sports', 'basketball', 'activity', 'Basketballplatz', 'Basketball court'),
  rule(['sport.tennis'], 'sports', 'tennis', 'activity', 'Tennisplatz', 'Tennis court'),
  rule(['sport.soccer'], 'sports', 'soccer', 'activity', 'Fußballplatz', 'Football pitch'),
  rule(['sport.stadium'], 'sports', 'stadium', 'activity', 'Stadion', 'Stadium'),
  rule(['sport'], 'sports', 'sport', 'activity', 'Sportanlage', 'Sports venue'),
  rule(['entertainment.culture.theatre'], 'tourism', 'theatre', 'outing', 'Theater', 'Theatre'),
  rule(['entertainment.museum', 'tourism.museum'], 'tourism', 'museum', 'outing', 'Museum', 'Museum'),
  rule(['leisure.playground'], 'leisure', 'playground', 'outing', 'Spielplatz', 'Playground'),
  rule(['leisure.park', 'leisure.garden', 'natural.wood', 'natural.forest', 'national_park', 'beach'], 'leisure', 'park', 'outing', 'Park', 'Park'),
  rule(['tourism.sights', 'tourism.attraction', 'tourism.viewpoint', 'heritage', 'fountain', 'artwork', 'monument', 'memorial', 'tourism.fountain', 'tourism.artwork', 'tourism.monument', 'tourism.memorial'], 'tourism', 'landmark', 'outing', 'Ausflugsziel', 'Place to visit'),
  rule(['catering.cafe'], 'food', 'cafe', 'food', 'Café', 'Cafe'),
  rule(['catering.restaurant'], 'food', 'restaurant', 'food', 'Restaurant', 'Restaurant'),
  rule(['catering.bar', 'catering.pub'], 'nightlife', 'bar', 'food', 'Bar', 'Bar'),
  rule(['catering.fast_food'], 'food', 'fast_food', 'food', 'Imbiss', 'Fast food'),
  rule(['catering.ice_cream'], 'food', 'ice_cream', 'food', 'Eisdiele', 'Ice cream shop'),
  rule(['catering.bakery'], 'food', 'bakery', 'food', 'Bäckerei', 'Bakery'),
  rule(['catering'], 'food', 'catering', 'food', 'Gastronomie', 'Food & drink'),
  rule(['adult.nightclub'], 'nightlife', 'bar', 'other', 'Club', 'Nightclub'),
];

export function normalizePlaceCategories(value: unknown): string[] {
  const tags = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return [...new Set(tags.filter((tag): tag is string => typeof tag === 'string').map(tag => tag.trim().toLowerCase()).filter(Boolean))].sort();
}

export function classifyPlace(categories: unknown): PlaceKind {
  const tags = normalizePlaceCategories(categories);
  const found = rules.find(item => tags.some(tag => item.prefixes.some(prefix => tag === prefix || tag.startsWith(prefix + '.'))));
  if (found) { const { prefixes: _, ...kind } = found; return kind; }
  const [root = 'other', ...rest] = (tags[0] || '').split('.');
  return { primaryCategory: root || 'other', subCategory: rest.join('_') || 'other', group: 'other', de: 'Ort', en: 'Place' };
}

type NameSource = { name?: unknown; street?: unknown; address_line1?: unknown; categories?: unknown; datasource?: { raw?: Record<string, unknown> }; result_type?: unknown };
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const placeholders = /^(unbekannter ort|unbenannter ort|unbekannte entität|unknown (place|location)|unnamed(?: place)?|unbenannt|no name)$/i;
const streetPattern = /(?:straße|strasse|str\.|weg|allee|gasse|chaussee|damm|ufer|\bstreet|\broad|\blane)(?:\s+\d+[a-z]?)?$/i;
const fold = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Derive factual facility titles from tags/address; never invent a venue name. */
export function getPlaceDisplayName(source: NameSource, language: 'de' | 'en' = 'de'): string {
  const kind = classifyPlace(source.categories);
  const localized = source.name && typeof source.name === 'object' && !Array.isArray(source.name) ? source.name as Record<string, unknown> : null;
  const raw = localized ? text(localized[language]) || text(localized.de) || text(localized.en) : text(source.name);
  const name = placeholders.test(raw) ? '' : raw;
  const street = text(source.street);
  const address = text(source.address_line1);
  const streetOnly = !!name && ((!!street && fold(name) === fold(street)) ||
    (streetPattern.test(name) && !/spielplatz|playground|restaurant|café|cafe|schwimmbad|kino|museum|park|zoo/i.test(name)));
  const label = kind[language];
  if (name && !streetOnly) {
    const facilityWords: Record<string, RegExp> = {
      playground: /spielplatz|playground/i, basketball: /basketball/i,
      tennis: /tennis/i, soccer: /fußball|fussball|football|soccer/i,
    };
    return facilityWords[kind.subCategory] && !facilityWords[kind.subCategory].test(name) ? `${label} ${name}` : name;
  }
  if (streetOnly && kind.subCategory !== 'other') return `${label} ${name}`;
  const canDerive = ['playground', 'basketball', 'tennis', 'soccer', 'swimming_pool'].includes(kind.subCategory);
  const location = street || (streetPattern.test(address) ? address : '');
  return canDerive && location ? `${label} ${location}` : '';
}

export function isUsableDiscoveryPlace(source: NameSource, categories: unknown = source.categories): boolean {
  const tags = normalizePlaceCategories(categories);
  if (!tags.length || tags.some(tag => /^(administrative|populated_place)(\.|$)/.test(tag))) return false;
  const raw = source.datasource?.raw || {};
  // Explicit lifecycle/access evidence is stronger than stale provider categories.
  if (['disused', 'abandoned', 'demolished', 'destroyed', 'removed', 'closed'].some(key =>
    raw[key] === true || raw[key] === 'yes' || raw[key] === 'true')) return false;
  if (raw.access === 'private' || raw.access === 'no') return false;
  if (Object.entries(raw).some(([key, value]) => /^(disused|abandoned|demolished|destroyed|removed):(amenity|leisure|tourism|sport)$/.test(key) &&
    typeof value === 'string' && value !== '' && value !== 'no')) return false;
  if (raw.boundary === 'administrative' || ['city', 'suburb', 'district', 'neighbourhood', 'postcode'].includes(text(source.result_type))) return false;
  const name = getPlaceDisplayName({ ...source, categories: tags });
  if (!name) return false;
  if (/^\d{4,5}(?:\s|$)/.test(name)) return false;
  const kind = classifyPlace(tags);
  // Area/direction names on green polygons do not identify a usable destination.
  if (kind.subCategory === 'park' && /^(mitte|zentrum|innenstadt|nord|süd|ost|west|north|south|east|west|park|grünfläche)$/i.test(name)) return false;
  return true;
}

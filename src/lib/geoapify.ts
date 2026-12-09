'use client';

import { GEOAPIFY_API_KEY } from '@/lib/config';
import type { Place, GeoapifyFeature, UserPreferences } from '@/lib/types';
import { calculateRelevanceScore } from '@/lib/ranking';
import { debugLog } from '@/lib/debug';
import { formatAddressToCityZip } from '@/lib/geo-utils';
import { normalizePlaceCategories, isUsableDiscoveryPlace } from './place-semantics';

export const ALLOWED_PLACE_DETAIL_FEATURES = new Set([
  'details',
  'building',
  'details.names',
  'details.population',
  'details.full_geometry',
]);

/**
 * Centralized defensive normalization rule for place names:
 * - String: trim and use it when non-empty
 * - Number: convert with String(value)
 * - Null, undefined, arrays, objects, or invalid values: use fallbackVal or fallbackLabel
 */
export function normalizePlaceName(
  nameVal: any,
  fallbackVal: any = null,
  fallbackLabel: string = "Unbekannter Ort"
): string {
  if (typeof nameVal === 'string') {
    const trimmed = nameVal.trim();
    if (trimmed) return trimmed;
  } else if (typeof nameVal === 'number' && !isNaN(nameVal)) {
    return String(nameVal);
  }

  if (typeof fallbackVal === 'string') {
    const trimmedFallback = fallbackVal.trim();
    if (trimmedFallback) return trimmedFallback;
  } else if (typeof fallbackVal === 'number' && !isNaN(fallbackVal)) {
    return String(fallbackVal);
  }

  return fallbackLabel;
}

/**
 * Stufe 0A: Absoluter Abbruch (Hard Veto)
 * Blockiert das Rendering dieser Knoten und ihrer Sub-Kategorien bedingungslos via .startsWith()
 */
export const BASE_HARD_VETO = [
  "adult.adult_gaming_centre",
  "adult.brothel",
  "adult.casino",
  "adult.stripclub",
  "adult.swingerclub",
  "administrative",
  "administrative.city_level",
  "administrative.continent_level",
  "administrative.country_level",
  "administrative.country_part_level",
  "administrative.county_level",
  "administrative.district_level",
  "administrative.neighbourhood_level",
  "administrative.state_level",
  "administrative.suburb_level",
  "building.dormitory",
  "building.driving_school",
  "building.garage",
  "building.healthcare",
  "building.holiday_house",
  "building.industrial",
  "building.kindergarten",
  "building.military",
  "building.office",
  "building.parking",
  "building.prison",
  "building.residential",
  "building.school",
  "building.service",
  "building.toilet",
  "building.transportation",
  "childcare",
  "childcare.kindergarten",
  "commercial.convenience",
  "commercial.discount_store",
  "commercial.elektronics",
  "commercial.erotic",
  "commercial.food_and_drink.butcher",
  "commercial.gas",
  "commercial.health_and_beauty.optician",
  "commercial.health_and_beauty.pharmacy",
  "commercial.houseware_and_hardware",
  "commercial.houseware_and_hardware.building_materials",
  "commercial.houseware_and_hardware.building_materials.doors",
  "commercial.houseware_and_hardware.building_materials.flooring",
  "commercial.houseware_and_hardware.building_materials.glaziery",
  "commercial.houseware_and_hardware.building_materials.paint",
  "commercial.houseware_and_hardware.building_materials.tiles",
  "commercial.houseware_and_hardware.building_materials.windows",
  "commercial.houseware_and_hardware.doityourself",
  "commercial.houseware_and_hardware.fireplace",
  "commercial.houseware_and_hardware.hardware_and_tools",
  "commercial.houseware_and_hardware.swimming_pool",
  "commercial.outdoor_and_sport.bicycle",
  "commercial.pet",
  "commercial.pyrotechnics",
  "commercial.supermarket",
  "commercial.vehicle",
  "commercial.weapons",
  "education.college",
  "education.driving_school",
  "education.language_school",
  "education.music_school",
  "education.school",
  "emergency",
  "emergency.access_point",
  "emergency.air_rescue_service",
  "emergency.ambulance_station",
  "emergency.assembly_point",
  "emergency.bleed_control_kit",
  "emergency.control_centre",
  "emergency.defibrillator",
  "emergency.disaster_help_point",
  "emergency.disaster_response",
  "emergency.drinking_water",
  "emergency.dry_riser_inlet",
  "emergency.emergency_ward_entrance",
  "emergency.fire_alarm_box",
  "emergency.fire_detection_system",
  "emergency.fire_extinguisher",
  "emergency.fire_flapper",
  "emergency.fire_hose",
  "emergency.fire_hydrant",
  "emergency.fire_lookout",
  "emergency.fire_service_inlet",
  "emergency.fire_water_pond",
  "emergency.first_aid",
  "emergency.first_aid_kit",
  "emergency.key_depot",
  "emergency.landing_site",
  "emergency.life_ring",
  "emergency.lifeguard",
  "emergency.lifeguard_base",
  "emergency.marine_rescue",
  "emergency.mountain_rescue",
  "emergency.phone",
  "emergency.rescue_box",
  "emergency.siren",
  "emergency.slipway",
  "emergency.suction_point",
  "emergency.water_rescue",
  "emergency.water_tank",
  "healthcare",
  "healthcare.clinic_or_praxis",
  "healthcare.clinic_or_praxis.allergology",
  "healthcare.clinic_or_praxis.cardiology",
  "healthcare.clinic_or_praxis.dermatology",
  "healthcare.clinic_or_praxis.endocrinology",
  "healthcare.clinic_or_praxis.gastroenterology",
  "healthcare.clinic_or_praxis.general",
  "healthcare.clinic_or_praxis.gynaecology",
  "healthcare.clinic_or_praxis.occupational",
  "healthcare.clinic_or_praxis.ophthalmology",
  "healthcare.clinic_or_praxis.orthopaedics",
  "healthcare.clinic_or_praxis.otolaryngology",
  "healthcare.clinic_or_praxis.paediatrics",
  "healthcare.clinic_or_praxis.psychiatry",
  "healthcare.clinic_or_praxis.pulmonology",
  "healthcare.clinic_or_praxis.radiology",
  "healthcare.clinic_or_praxis.rheumatology",
  "healthcare.clinic_or_praxis.trauma",
  "healthcare.clinic_or_praxis.urology",
  "healthcare.clinic_or_praxis.vascular_surgery",
  "healthcare.dentist",
  "healthcare.dentist.orthodontics",
  "healthcare.hospital",
  "healthcare.pharmacy",
  "low_emission_zone",
  "memorial",
  "memorial.buddhist",
  "memorial.cemetery",
  "memorial.cemetery.sector",
  "memorial.christian",
  "memorial.christian.catholic",
  "memorial.christian.orthodox",
  "memorial.christian.protestant",
  "memorial.graveyard",
  "memorial.hindu",
  "memorial.jewish",
  "memorial.muslim",
  "office.accountant",
  "office.advertising_agency",
  "office.architect",
  "office.association",
  "office.charity",
  "office.company",
  "office.consulting",
  "office.diplomatic",
  "office.educational_institution",
  "office.employment_agency",
  "office.energy_supplier",
  "office.estate_agent",
  "office.financial",
  "office.financial_advisor",
  "office.forestry",
  "office.foundation",
  "office.government",
  "office.government.administrative",
  "office.government.agriculture",
  "office.government.cadaster",
  "office.government.customs",
  "office.government.education",
  "office.government.environment",
  "office.government.forestry",
  "office.government.healthcare",
  "office.government.legislative",
  "office.government.migration",
  "office.government.ministry",
  "office.government.prosecutor",
  "office.government.public_service",
  "office.government.register_office",
  "office.government.social_security",
  "office.government.social_services",
  "office.government.tax",
  "office.government.transportation",
  "office.insurance",
  "office.it",
  "office.lawyer",
  "office.logistics",
  "office.newspaper",
  "office.non_profit",
  "office.notary",
  "office.political_party",
  "office.religion",
  "office.research",
  "office.security",
  "office.tax_advisor",
  "office.telecommunication",
  "office.travel_agent",
  "office.water_utility",
  "parking",
  "parking.bicycles",
  "parking.cars",
  "parking.cars.multistorey",
  "parking.cars.rooftop",
  "parking.cars.surface",
  "parking.cars.underground",
  "parking.motorcycle",
  "parking.multistorey",
  "parking.rooftop",
  "parking.surface",
  "parking.underground",
  "pet.crematorium",
  "pet.veterinary",
  "political",
  "postal_code",
  "power",
  "power.generator",
  "power.generator.biomass",
  "power.generator.coal",
  "power.generator.gas",
  "power.generator.geothermal",
  "power.generator.hydro",
  "power.generator.nuclear",
  "power.generator.oil",
  "power.generator.solar",
  "power.generator.wind",
  "power.line",
  "power.minor_line",
  "power.plant",
  "power.plant.biomass",
  "power.plant.coal",
  "power.plant.gas",
  "power.plant.geothermal",
  "power.plant.hydro",
  "power.plant.nuclear",
  "power.plant.oil",
  "power.plant.solar",
  "power.plant.waste",
  "power.plant.wind",
  "power.substation",
  "power.transformer",
  "school",
  "kindergarten",
  "service.ambulance_station",
  "service.crematorium",
  "service.crematorium.human",
  "service.crematorium.pet",
  "service.fire_station",
  "service.funeral_directors",
  "service.funeral_hall",
  "service.mortuary",
  "service.place_of_mourning",
  "service.police",
  "service.social_facility",
  "service.social_facility.clothers",
  "service.social_facility.food",
  "service.social_facility.shelter",
  "service.vehicle",
  "service.vehicle.car_wash",
  "service.vehicle.charging_station",
  "service.vehicle.fuel",
  "service.vehicle.repair",
  "service.vehicle.repair.car",
  "service.vehicle.repair.motorcycle",
  "tourism.information",
  "tourism.information.map",
  "tourism.information.office",
  "tourism.information.ranger_station",
  "tourism.sights.memorial",
  "tourism.sights.memorial.aircraft",
  "tourism.sights.memorial.boundary_stone",
  "tourism.sights.memorial.locomotive",
  "tourism.sights.memorial.milestone",
  "tourism.sights.memorial.monument",
  "tourism.sights.memorial.necropolis",
  "tourism.sights.memorial.pillory",
  "tourism.sights.memorial.railway_car",
  "tourism.sights.memorial.ship",
  "tourism.sights.memorial.tank",
  "tourism.sights.memorial.tomb",
  "tourism.sights.memorial.tumulus",
  "tourism.sights.memorial.wayside_cross",
  "commercial.health_and_beauty.medical_supply",
  "accommodation.hostel"
];

/**
 * Stufe 0B: Relativer Abbruch (Soft Veto)
 */
export const BASE_SOFT_VETO = [
  "accommodation",
  "accommodation.apartment",
  "accommodation.chalet",
  "accommodation.guest_house",
  "accommodation.hostel",
  "accommodation.hotel",
  "accommodation.hut",
  "accommodation.motel",
  "amenity",
  "amenity.drinking_water",
  "amenity.give_box",
  "amenity.give_box.books",
  "amenity.give_box.food",
  "amenity.toilet",
  "building.college",
  "commercial",
  "heritage",
  "heritage.unesco",
  "highway",
  "highway.busway",
  "highway.cycleway",
  "highway.footway",
  "highway.living_street",
  "highway.motorway",
  "highway.motorway.junction",
  "highway.motorway.link",
  "highway.path",
  "highway.pedestrian",
  "highway.primary",
  "highway.primary.link",
  "highway.public",
  "highway.residential",
  "highway.secondary",
  "highway.secondary.link",
  "highway.service",
  "highway.tertiary",
  "highway.tertiary.link",
  "highway.track",
  "highway.trunk",
  "highway.trunk.link",
  "office",
  "office.coworking",
  "pet",
  "pet.service",
  "pet.shop",
  "populated_place",
  "populated_place.allotments",
  "populated_place.borough",
  "populated_place.city",
  "populated_place.city_block",
  "populated_place.county",
  "populated_place.district",
  "populated_place.hamlet",
  "populated_place.municipality",
  "populated_place.neighbourhood",
  "populated_place.province",
  "populated_place.quarter",
  "populated_place.region",
  "populated_place.state",
  "populated_place.subdistrict",
  "populated_place.suburb",
  "populated_place.town",
  "populated_place.township",
  "populated_place.village",
  "public_transport",
  "public_transport.aerialway",
  "public_transport.bus",
  "public_transport.ferry",
  "public_transport.light_rail",
  "public_transport.monorail",
  "public_transport.subway",
  "public_transport.subway.entrance",
  "public_transport.train",
  "public_transport.tram",
  "rental",
  "rental.bicycle",
  "rental.boat",
  "rental.car",
  "rental.ski",
  "rental.storage",
  "service",
  "service.beauty",
  "service.beauty.hairdresser",
  "service.beauty.massage",
  "service.beauty.spa",
  "service.bookmaker",
  "service.cleaning",
  "service.cleaning.dry_cleaning",
  "service.cleaning.laundry",
  "service.cleaning.lavoir",
  "service.estate_agent",
  "service.financial",
  "service.financial.atm",
  "service.financial.bank",
  "service.financial.bureau_de_change",
  "service.financial.money_lender",
  "service.financial.money_transfer",
  "service.financial.payment_terminal",
  "service.locksmith",
  "service.post",
  "service.post.box",
  "service.post.office",
  "service.recycling",
  "service.recycling.bin",
  "service.recycling.centre",
  "service.recycling.container",
  "service.tailor",
  "service.taxi",
  "service.travel_agency",
  "building.university",
  "production.factory",
  "building.accommodation",
  "building.public_and_civil",
  "man_made"
];

/**
 * Stufe 0C: Erlaubte Ausnahmen (Whitelist)
 */
export const BASE_WHITELIST = [
  "entertainment",
  "building.tourism",
  "tourism",
  "tourism.attraction",
  "building",
  "entertainment.museum",
  "tourism.sights.museum",
  "education.library",
  "tourism.sights.place_of_worship",
  "building.historic",
  "heritage",
  "heritage.unesco",
  "adult.nightclub",
  "building.entertainment",
  "commercial.shopping_mall",
  "entertainment.aquarium",


  "internet_access",
  "internet_access.free",
  "internet_access.for_customers",
  "wheelchair",
  "wheelchair.yes",
  "wheelchair.limited",
  "dogs",
  "dogs.yes",
  "dogs.leashed",
  "no-dogs",
  "access",
  "access.yes",
  "access.not_specified",
  "access_limited",
  "access_limited.private",
  "access_limited.customers",
  "access_limited.with_permit",
  "access_limited.services",
  "no_access",
  "fee",
  "no_fee",
  "no_fee.no",
  "no_fee.not_specified",
  "named",
  "vegetarian",
  "vegetarian.only",
  "vegan",
  "vegan.only",
  "halal",
  "halal.only",
  "kosher",
  "kosher.only",
  "organic",
  "organic.only",
  "gluten_free",
  "sugar_free",
  "egg_free",
  "soy_free"

];

/**
 * Ermittelt den deterministischen Veto-Status basierend auf Hierarchie-Tiefe und Priorität.
 * FINALE Prioritätsmatrix: 
 * 3 = Hard Veto (Sicherheit zuerst)
 * 2 = Soft Veto (Bedingtes Veto)
 * 1 = Whitelist (Passive Rettung)
 * 0 = Keine Übereinstimmung
 */
export function getPlaceVetoStatus(placeTags: string[], softVetoList: string[], hardVetoList: string[], whitelist: string[]): string {
  let currentMaxDepth = 0;
  let currentPriority = 0;
  let finalStatus = "none";

  for (const tag of placeTags) {
    if (!tag) continue;
    const depth = tag.split('.').length;

    let tagDepth = 0;
    let tagPriority = 0;
    let tagStatus = "none";

    // DETERMINISTISCHE PRÜFUNG (EXAKTER TREFFER)
    if (hardVetoList.includes(tag)) {
      tagDepth = depth;
      tagPriority = 3;
      tagStatus = "hard";
    } else if (softVetoList.includes(tag)) {
      tagDepth = depth;
      tagPriority = 2;
      tagStatus = "soft";
    } else if (whitelist.includes(tag)) {
      tagDepth = depth;
      tagPriority = 1;
      tagStatus = "none";
    }
    // PRÜFUNG DER HIERARCHIE (PREFIX-TREFFER)
    else {
      // Höchste Priorität: Hard Veto Präfixe
      for (const entry of hardVetoList) {
        if (tag.startsWith(entry + '.')) {
          const entryDepth = entry.split('.').length;
          if (entryDepth > tagDepth || (entryDepth === tagDepth && tagPriority < 3)) {
            tagDepth = entryDepth;
            tagPriority = 3;
            tagStatus = "hard";
          }
        }
      }
      // Zweite Priorität: Soft Veto Präfixe
      for (const entry of softVetoList) {
        if (tag.startsWith(entry + '.')) {
          const entryDepth = entry.split('.').length;
          if (entryDepth > tagDepth || (entryDepth === tagDepth && tagPriority < 2)) {
            tagDepth = entryDepth;
            tagPriority = 2;
            tagStatus = "soft";
          }
        }
      }
      // Dritte Priorität: Whitelist Präfixe
      for (const entry of whitelist) {
        if (tag.startsWith(entry + '.')) {
          const entryDepth = entry.split('.').length;
          if (entryDepth > tagDepth || (entryDepth === tagDepth && tagPriority < 1)) {
            tagDepth = entryDepth;
            tagPriority = 1;
            tagStatus = "none";
          }
        }
      }
    }

    // Wenn ein Tag eine höhere Priorität hat oder bei gleicher Tiefe die Priorität steigt, 
    // dann überschreiben wir das globale Ergebnis für diesen Spot.
    if (tagPriority > currentPriority || (tagPriority === currentPriority && tagDepth > currentMaxDepth)) {
      currentMaxDepth = tagDepth;
      currentPriority = tagPriority;
      finalStatus = tagStatus;
    }
  }

  return finalStatus;
}

/**
 * Statische Metadaten-Attribute (Conditions)
 */
export const CONDITION_PREFIXES = [
  "internet_access", "wheelchair", "dogs", "access", "access_limited",
  "no_access", "fee", "no_fee", "named", "vegetarian", "vegan",
  "halal", "kosher", "organic", "gluten_free", "sugar_free", "egg_free", "soy_free"
];

export const GLOBAL_EXCLUDE_STRING = [...BASE_HARD_VETO].slice(0, 10).join(',');

const BLACKLIST_REGEX = /sex|porn|fetish|escort|nudity|brothel|gaming_centre|erotic/i;

export const isSanitized = (text: string, tags: string[]): boolean => {
  if (BLACKLIST_REGEX.test(text)) return false;
  return !tags.some(tag => {
    if (tag === 'adult.nightclub' || tag.startsWith('adult.nightclub.')) return false;
    return BLACKLIST_REGEX.test(tag);
  });
};

export const applyFilters = (
  items: any[],
  activeCategories: string[] = [],
  userBlacklist: string[] = [],
  isGlobalSearch: boolean = false
) => {
  // Wir trennen strikt: System-Vetos vs. UI-Kategorie-Zuweisung
  const combinedSoftVetoList = BASE_SOFT_VETO;
  const combinedHardVetoList = [...BASE_HARD_VETO, ...userBlacklist];

  return items.filter(item => {
    const props = item.properties || {};
    const name = props.name || props.address_line1 || "";
    const address = props.address_line2 || "";
    const allTags = normalizePlaceCategories(item.tags ?? props.categories);
    if (!isUsableDiscoveryPlace(props, allTags)) return false;

    // Keine Tags? Dann handelt es sich meist um nutzlose Geo-Polygone oder Duplikate ohne echten Wert. Weg damit!
    if (allTags.length === 0) return false;

    // Phase 1: Data Sanitization (Regex Blacklist)
    if (!isSanitized(name + " " + address, allTags)) return false;

    const isStolperstein = props.datasource?.raw?.memorial === 'stolperstein';
    if (isStolperstein) return false;

    // Filter out unnamed generic areas where fallback name is just a postal code or postal code + city name
    if (!props.name) {
      const postalCodeRegex = /^\d{4,5}(\s+[A-Za-zÄÖÜäöüßéèàáíóú\s\-]+)?$/;
      if (postalCodeRegex.test(name.trim())) return false;
    }

    // --- STUFE 1: POSITIV-PRÜFUNG (UI-KATEGORIE EINSCHLUSS) ---
    // Bypass: Im Globalen Suchmodus (Null-State) oder wenn kein Tab gewählt ist, passiert ALLES diese Stufe.
    const passesCategoryFilter = isGlobalSearch || activeCategories.length === 0 ||
      allTags.some(tag =>
        activeCategories.includes(tag) ||
        activeCategories.some(cat => tag.startsWith(cat + '.'))
      );

    if (!passesCategoryFilter) return false;

    // --- STUFE 2: SYSTEM-VETOS (EXKLUSION) ---
    // Determinierte Prüfung gegen System-Listen (Hard Veto hat Priorität 3)
    const vetoStatus = getPlaceVetoStatus(allTags, combinedSoftVetoList, combinedHardVetoList, BASE_WHITELIST);
    if (vetoStatus === "hard") return false;

    const coreTags = allTags.filter(tag =>
      !CONDITION_PREFIXES.some(prefix => tag === prefix || tag.startsWith(`${prefix}.`))
    );

    const specificCoreTags = coreTags.filter(tag =>
      !coreTags.some(otherTag => otherTag !== tag && otherTag.startsWith(`${tag}.`))
    );

    // SOLELY EXCLUDED CHECK (SOFT)
    // Wenn alle Tags eines Spots Soft-Vetos sind (und kein Whitelist-Tag rettet), wird er gefiltert.
    if (specificCoreTags.length > 0) {
      const isSolelyExcluded = specificCoreTags.every(tag => {
        return getPlaceVetoStatus([tag], combinedSoftVetoList, combinedHardVetoList, BASE_WHITELIST) === "soft";
      });
      if (isSolelyExcluded) return false;
    }

    return true;
  });
};

// Die Punkte-Berechnung erfolgt nun zentral via calculateRelevanceScore aus der ranking.ts

/**
 * Redacts API keys in URLs for safe logging without leaking credentials.
 */
export function sanitizeUrlForLogging(url: string): string {
  return url.replace(/([?&]apiKey=)[^&]+/gi, '$1***');
}

/**
 * Builds circle filter parameter for Geoapify API.
 * Format: filter=circle:lon,lat,radiusMeters
 */
export function buildCircleFilter(lon: number, lat: number, radiusMeters: number): string {
  return `filter=circle:${lon},${lat},${radiusMeters}`;
}

/**
 * Builds proximity bias parameter for Geoapify API.
 * Format: bias=proximity:lon,lat
 */
export function buildProximityBias(lon: number, lat: number): string {
  return `bias=proximity:${lon},${lat}`;
}

/**
 * Serializes categories for Geoapify Places API URL.
 * Multiple categories share one comma-separated query parameter.
 */
export function buildGeoapifyCategoriesParam(categories: string[] | string): string {
  const catArray = Array.isArray(categories)
    ? categories
    : (typeof categories === 'string' ? categories.split(',') : [])
        .map(c => c.trim())
        .filter(Boolean);

  if (catArray.length === 0) return '';
  return `categories=${encodeURIComponent(catArray.join(','))}`;
}

/**
 * Helper to construct Geoapify Places API URL.
 */
export function buildGeoapifyPlacesUrl(options: {
  lat: number;
  lon: number;
  radiusMeters: number;
  categories?: string[] | string;
  limit?: number;
  offset?: number;
  conditions?: string;
  apiKey?: string;
}): string {
  const {
    lat,
    lon,
    radiusMeters,
    categories,
    limit,
    offset,
    conditions,
    apiKey = GEOAPIFY_API_KEY,
  } = options;

  const queryParts: string[] = [];

  const catParam = categories ? buildGeoapifyCategoriesParam(categories) : '';
  if (catParam) {
    queryParts.push(catParam);
  }

  queryParts.push(buildCircleFilter(lon, lat, radiusMeters));
  queryParts.push(buildProximityBias(lon, lat));

  if (limit !== undefined) {
    queryParts.push(`limit=${limit}`);
  }
  if (offset !== undefined) {
    queryParts.push(`offset=${offset}`);
  }
  if (conditions) {
    queryParts.push(`conditions=${encodeURIComponent(conditions)}`);
  }
  queryParts.push(`apiKey=${apiKey}`);

  return `https://api.geoapify.com/v2/places?${queryParts.join('&')}`;
}

/**
 * Safe fetch wrapper for Geoapify API requests.
 * Extracts response text on !response.ok, logs details safely without leaking secrets,
 * and throws descriptive error.
 */
export async function safeFetchGeoapify(url: string, contextInfo?: Record<string, any>): Promise<any> {
  const response = await fetch(url);

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    const safeUrl = sanitizeUrlForLogging(url);

    if (process.env.NODE_ENV === 'development') {
      console.error('[GEOAPIFY ERROR]', {
        status: response.status,
        statusText: response.statusText,
        url: safeUrl,
        body,
        ...contextInfo,
      });
    } else {
      console.error('[GEOAPIFY ERROR]', {
        status: response.status,
        statusText: response.statusText,
      });
    }

    const error = new Error(`Geoapify API error (${response.status}): ${body}`);
    (error as any).status = response.status;
    (error as any).body = body;
    throw error;
  }

  return response.json();
}

export async function fetchNearbyPlaces(
  lat: number,
  lon: number,
  radiusMeters: number,
  categories: string[],
  limit: number,
  offset: number
): Promise<Place[]> {
  let targetCategories: string[] = categories.length === 0 || categories.includes('all')
    ? ["entertainment", "leisure", "sport", "tourism", "catering", "heritage", "adult.nightclub"]
    : categories.slice(0, 10);
  const fetchLimit = Math.max(limit, 45);

  try {
    const data = await callGeoapifyGateway('places', {
      categories: targetCategories.join(','),
      filter: `circle:${lon},${lat},${radiusMeters}`,
      bias: `proximity:${lon},${lat}`,
      limit: String(fetchLimit),
      offset: String(offset),
    });
    if (!data.features) return [];
    const rawFeatures = data.features || [];
    const itemsToFilter = rawFeatures.map((f: any) => ({
      tags: Array.isArray(f.properties.categories) ? f.properties.categories : [f.properties.categories],
      properties: f.properties,
      distance: f.properties.distance || 0
    }));
    const safeItems = applyFilters(itemsToFilter);
    return safeItems.map((item: any) => {
      const props = item.properties;
      let rating;
      if (props.datasource?.raw?.rating) {
        const parsedRating = parseFloat(props.datasource.raw.rating);
        if (!isNaN(parsedRating)) rating = Math.max(0, Math.min(5, parsedRating));
      }
      const categories = Array.isArray(props.categories) ? props.categories : [props.categories];
      return {
        id: props.place_id,
        name: normalizePlaceName(props.name, props.address_line1, "Unbekannter Ort"),
        address: props.address_line2,
        categories: categories,
        lat: props.lat,
        lon: props.lon,
        rating: rating,
        distance: props.distance,
        openingHours: props.opening_hours || props.datasource?.raw?.opening_hours || null,
        relevanceScore: calculateRelevanceScore(categories)
      } as Place;
    });
  } catch (error) {
    console.error('Fetch error:', error);
    return [];
  }
}

export async function searchTextPlaces(text: string, lat: number, lon: number): Promise<Place[]> {
  try {
    const data = await callGeoapifyGateway('geocoding', {
      text,
      filter: `circle:${lon},${lat},50000`,
      bias: `proximity:${lon},${lat}`,
    });

    if (!data.results) return [];

    const placesWithDetails = await Promise.all(data.results.slice(0, 10).map(async (item: any) => {
      const categories = Array.isArray(item.categories) ? item.categories : (item.category ? [item.category] : []);
      const placeId = item.place_id;

      if (placeId) {
        try {
          const detailsData = await callGeoapifyGateway('place_details', { id: placeId });
          const detailedCategories = detailsData.features?.[0]?.properties?.categories || categories;
          return {
            id: placeId,
            name: normalizePlaceName(item.name, item.formatted, "Unbekannter Ort"),
            address: item.formatted,
            categories: detailedCategories,
            lat: item.lat,
            lon: item.lon,
              distance: item.distance || 0,
              relevanceScore: calculateRelevanceScore(detailedCategories)
            } as Place;
          } catch (e) {
            // detail enrichment fallback
          }
        }

      return {
        id: placeId || Math.random().toString(),
        name: normalizePlaceName(item.name, item.formatted, "Unbekannter Ort"),
        address: item.formatted,
        categories: categories,
        lat: item.lat,
        lon: item.lon,
        distance: item.distance || 0,
        relevanceScore: calculateRelevanceScore(categories)
      } as Place;
    }));

    return placesWithDetails;
  } catch (error) {
    console.error("Text search failed:", error);
    return [];
  }
}

let pendingCacheHits = 0;
let pendingCacheMisses = 0;
let telemetryTimer: any = null;

export function recordCacheHitBatch() {
  pendingCacheHits++;
  scheduleTelemetryFlush();
}

export function recordCacheMissBatch() {
  pendingCacheMisses++;
  scheduleTelemetryFlush();
}

function scheduleTelemetryFlush() {
  if (telemetryTimer) return;
  telemetryTimer = setTimeout(async () => {
    telemetryTimer = null;
    const hits = pendingCacheHits;
    const misses = pendingCacheMisses;
    pendingCacheHits = 0;
    pendingCacheMisses = 0;

    if (!hits && !misses) return;

    try {
      let token: string | null = null;
      if (typeof window !== 'undefined') {
        const { auth } = await import('@/lib/firebase/client');
        token = await auth?.currentUser?.getIdToken() || null;
      }

      const { fetchWithAppCheck } = await import('@/lib/api-client');
      await fetchWithAppCheck('/api/geoapify/telemetry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        idToken: token || undefined,
        body: JSON.stringify({ cacheHits: hits, cacheMisses: misses }),
      });
    } catch (e) {
      // Telemetry error silently ignored
    }
  }, 5000);
}

import { generateUUIDv4 } from '@/lib/uuid';

export async function callGeoapifyGateway(service: string, params: Record<string, any>): Promise<any> {
  recordCacheMissBatch();
  const usageEventId = generateUUIDv4();

  let token: string | null = null;
  if (typeof window !== 'undefined') {
    try {
      const { auth } = await import('@/lib/firebase/client');
      token = await auth?.currentUser?.getIdToken() || null;
    } catch (e) {
      // client auth token read failure
    }
  }

  const { fetchWithAppCheck } = await import('@/lib/api-client');
  const res = await fetchWithAppCheck('/api/geoapify', {
    method: 'POST',
    // The gateway also verifies tokens, rate limits and records usage server-side.
    timeoutMs: 45000,
    headers: {
      'Content-Type': 'application/json',
    },
    idToken: token || undefined,
    body: JSON.stringify({
      service,
      params,
      usageEventId,
    }),
  });

  if (!res.ok) {
    throw new Error(`Geoapify Gateway Error (${res.status})`);
  }

  const data = await res.json();
  // Geocoding defaults to GeoJSON; text search consumers also use JSON results.
  if (service === 'geocoding' && !data.results && Array.isArray(data.features)) {
    data.results = data.features.map((feature: any) => feature.properties);
  }
  return data;
}

export async function reverseGeocode(lat: number, lon: number): Promise<Place | null> {
  try {
    const data = await callGeoapifyGateway('reverse_geocoding', { lat: String(lat), lon: String(lon), limit: '1' });
    if (data.features && data.features.length > 0) {
      const props = data.features[0].properties;
      const isPoi = Boolean(props.name && typeof props.name === 'string' && props.name.trim());
      const cityZip = formatAddressToCityZip(props) || "Unbekannter Ort";
      const resolvedName = isPoi ? props.name.trim() : cityZip;
      const resolvedAddress = isPoi ? (props.address_line2 || props.formatted || cityZip) : cityZip;
      return {
        id: props.place_id,
        name: resolvedName,
        address: resolvedAddress,
        categories: props.categories || [],
        lat: props.lat,
        lon: props.lon,
        openingHours: props.opening_hours || props.datasource?.raw?.opening_hours || null,
        _rawProperties: props
      } as Place;
    }
  } catch (error) {
    console.error("Reverse Geocode failed:", error);
  }
  return null;
}

export async function reverseGeocodeCity(lat: number, lon: number): Promise<string | null> {
  try {
    const data = await callGeoapifyGateway('reverse_geocoding', { lat: String(lat), lon: String(lon), limit: '1' });
    if (data.features && data.features.length > 0) {
      const properties = data.features[0].properties || {};
      const resolvedName =
        properties.city ??
        properties.town ??
        properties.village ??
        properties.municipality ??
        properties.county ??
        properties.state ??
        null;
      return typeof resolvedName === 'string' && resolvedName.trim().length > 0 ? resolvedName.trim() : null;
    }
  } catch (error) {
    debugLog('location', 'CITY TRACE reverse geocode failed');
  }
  return null;
}

export function formatOnboardingLocationDisplay(location: {
  postalCode?: string | null;
  postcode?: string | null;
  postal_code?: string | null;
  city?: string | null;
  town?: string | null;
  village?: string | null;
  municipality?: string | null;
  region?: string | null;
  address?: string | null;
  label?: string | null;
  state?: string | null;
  country?: string | null;
  name?: string | null;
  county?: string | null;
}): string {
  if (!location) return "";
  const postalCode = location.postalCode || location.postcode || location.postal_code || "";
  const city =
    location.city ||
    location.town ||
    location.village ||
    location.municipality ||
    "";

  const display = [postalCode, city].filter(Boolean).join(" ").trim();
  return display || location.region || location.county || location.state || location.name || "";
}

export async function geocodeAddress(text: string): Promise<Place | null> {
  if (!text) return null;
  try {
    const data = await callGeoapifyGateway('geocoding', { text, limit: '1' });
    if (data.features && data.features.length > 0) {
      const props = data.features[0].properties;
      const isPoi = Boolean(props.name && typeof props.name === 'string' && props.name.trim());
      const cityZip = formatAddressToCityZip(props) || "Unbekannter Ort";
      const resolvedName = isPoi ? props.name.trim() : cityZip;
      const resolvedAddress = isPoi ? (props.address_line2 || props.formatted || cityZip) : cityZip;
      return {
        id: props.place_id,
        name: resolvedName,
        address: resolvedAddress,
        categories: props.categories || [],
        lat: props.lat,
        lon: props.lon,
        openingHours: props.opening_hours || props.datasource?.raw?.opening_hours || null,
        _rawProperties: props
      } as Place;
    }
  } catch (error) {
    console.error("Geocode Address failed:", error);
  }
  return null;
}

export async function autocompletePlaces(text: string): Promise<Place[]> {
  if (!text || text.length < 3) return [];
  try {
    const data = await callGeoapifyGateway('autocomplete', { text, limit: '5' });
    if (data.features) {
      return data.features.map((f: any) => {
        const props = f.properties;
        const isPoi = Boolean(props.name && typeof props.name === 'string' && props.name.trim());
        const cityZip = formatAddressToCityZip(props) || "Unbekannter Ort";
        const resolvedName = isPoi ? props.name.trim() : cityZip;
        const resolvedAddress = isPoi ? (props.address_line2 || props.formatted || cityZip) : cityZip;
        return {
          id: props.place_id,
          name: resolvedName,
          address: resolvedAddress,
          categories: props.categories || [],
          lat: props.lat,
          lon: props.lon,
          openingHours: props.opening_hours || props.datasource?.raw?.opening_hours || null,
          _rawProperties: props
        } as Place;
      });
    }
  } catch (error) {
    console.error("Autocomplete failed:", error);
  }
  return [];
}

/**
 * Diagnostik-Funktion: Ruft ungefilderte Informationen zu einem Ort ab.
 * Wird ausschließlich im Debug-Kontext (/debug) verwendet, um Veto-Kollisionen zu identifizieren.
 */
export async function fetchUnfilteredPlaceInfo(searchQuery: string) {
  try {
    const response = await fetch(`/api/debug-search?text=${encodeURIComponent(searchQuery)}`);
    if (!response.ok) throw new Error("API Request failed");
    const data = await response.json();

    if (!data.results) return [];

    return data.results.map((item: any) => {
      // Defensive Extraktion der Tags für unterschiedliche API-Response-Formate
      // Geocoding-API nutzt oft 'category' (singular string), Places-API 'categories' (plural array)

      let extracted: string[] = [];

      if (item.categories && Array.isArray(item.categories)) {
        extracted = item.categories;
      } else if (item.category && typeof item.category === 'string') {
        extracted = [item.category];
      } else if (item.properties?.categories && Array.isArray(item.properties.categories)) {
        extracted = item.properties.categories;
      } else if (item.properties?.category && typeof item.properties.category === 'string') {
        extracted = [item.properties.category];
      }

      return {
        name: normalizePlaceName(item.name, item.formatted, "Unbekannte Entität"),
        address: item.formatted,
        rawCategories: extracted,
        // Führt die Logik isoliert aus, um das blockierende Tag zu diagnostizieren
        simulatedVetoStatus: getPlaceVetoStatus(extracted, BASE_SOFT_VETO, BASE_HARD_VETO, BASE_WHITELIST),
        relevanceScore: calculateRelevanceScore(extracted)
      };
    });
  } catch (error) {
    console.error("Diagnosis fetch failed:", error);
    return [];
  }
}

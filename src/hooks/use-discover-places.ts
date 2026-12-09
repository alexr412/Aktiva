'use client';

import { useState, useMemo, useEffect } from 'react';
import useSWRInfinite from 'swr/infinite';
import type { Place, Activity } from '@/lib/types';
import { useLocation } from '@/contexts/location-context';
import { usePlanningMode } from '@/contexts/planning-mode-context';
import { useAuth } from '@/hooks/use-auth';
import { usePlaceFeedPolicy } from '@/contexts/place-feed-policy-context';
import { getPlaceDisplayName, isUsableDiscoveryPlace, normalizePlaceCategories } from '@/lib/place-semantics';
import { useFavorites } from '@/contexts/favorites-context';
import { subscribeCommunityActivities } from '@/lib/firebase/firestore';
import { fetchPlaceBuckets, getDiscoveryDistanceKm } from '@/lib/place-discovery';
import { loadSpotCatalog } from '@/lib/firebase/spot-catalog-client';
import {
  getCachedTilePlaces,
  saveTilePlaces,
  searchCachedPlaces,
  pruneExpiredCache,
} from '@/lib/cache/places-cache';

const multiFetcher = async (keyObj: any) => {
  if (!keyObj) return [];

  const catalog = await loadSpotCatalog(keyObj.uid, keyObj);
  if (catalog) return catalog;
  if (keyObj.type === 'city_catalog') return { features: [], _catalog: true, _catalogHasMore: false };

  if (keyObj.type === 'multi_fetch_discovery') {
    const { lat, lng, radiusMeters } = keyObj;

    // 1. Versuche zuerst, frische Daten aus dem lokalen IndexedDB-Cache zu laden
    const cachedPlaces = await getCachedTilePlaces(lat, lng, radiusMeters);
    if (cachedPlaces && cachedPlaces.length >= 5) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[GEOAPIFY CACHE HIT] Loaded ${cachedPlaces.length} places from IndexedDB for tile`);
      }
      import('@/lib/geoapify').then(({ recordCacheHitBatch }) => recordCacheHitBatch());
      return { features: cachedPlaces, _fromCache: true };
    }

    const catGroup1 = "catering,entertainment,tourism,adult.nightclub";
    const catGroup2 = "leisure,sport,commercial.shopping_mall,building.tourism";

    const { callGeoapifyGateway } = await import('@/lib/geoapify');

    const { features: combinedFeatures } = await fetchPlaceBuckets([catGroup1, catGroup2], categories =>
      callGeoapifyGateway('places', {
        categories,
        filter: `circle:${lng},${lat},${radiusMeters}`,
        bias: `proximity:${lng},${lat}`,
        limit: '45',
      })
    );

    // Nach erfolgreichem Laden: Orte asynchron im lokalen Cache speichern
    if (combinedFeatures.length > 0) {
      const placesToCache: Place[] = combinedFeatures.map((f: any, idx: number) => {
        const props = f.properties || f;
        const fLat = f.geometry?.coordinates?.[1] ?? props.lat;
        const fLon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
        const id = props.place_id || props.id || `place_${idx}_${fLat}_${fLon}`;
        const name = getPlaceDisplayName(props);
        return {
          id,
          name,
          address: props.address_line2 || props.formatted || props.street || '',
          categories: props.categories || [],
          lat: fLat,
          lon: fLon,
          distance: props.distance ? props.distance / 1000 : undefined,
          rating: typeof props.rating === 'number' ? props.rating : undefined,
          relevanceScore: props.relevanceScore || 80,
        } as Place;
      });

      void saveTilePlaces(lat, lng, radiusMeters, placesToCache);
    }

    return { features: combinedFeatures };
  }

  // Für Kategorie- oder Paginierungs-Anfragen: Prüfen, ob passende Orte im Cache liegen
  if (!keyObj.offset && keyObj.radiusMeters) {
    const cachedPlaces = await getCachedTilePlaces(keyObj.lat, keyObj.lng, keyObj.radiusMeters);
    if (cachedPlaces && cachedPlaces.length > 0) {
      const activeCats = Array.isArray(keyObj.categories) ? keyObj.categories : (typeof keyObj.categories === 'string' ? keyObj.categories.split(',') : []);
      const matchingPlaces = cachedPlaces.filter(p => {
        if (activeCats.length === 0) return true;
        const pCats = p.categories || [];
        return pCats.some(cat =>
          activeCats.some((activeCat: string) =>
            cat === activeCat || cat.startsWith(activeCat + '.')
          )
        );
      });

      if (matchingPlaces.length >= 3) {
        import('@/lib/geoapify').then(({ recordCacheHitBatch }) => recordCacheHitBatch());
        return { features: matchingPlaces, _fromCache: true };
      }
    }
  }

  const { callGeoapifyGateway } = await import('@/lib/geoapify');
  const data = await callGeoapifyGateway('places', {
    categories: keyObj.categories || '',
    filter: `circle:${keyObj.lng},${keyObj.lat},${keyObj.radiusMeters}`,
    bias: `proximity:${keyObj.lng},${keyObj.lat}`,
    limit: '50',
    offset: String(keyObj.offset || 0),
  });

  if (data?.features && Array.isArray(data.features) && keyObj.lat && keyObj.lng) {
    const placesToCache: Place[] = data.features.map((f: any, idx: number) => {
      const props = f.properties || f;
      const fLat = f.geometry?.coordinates?.[1] ?? props.lat;
      const fLon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
      const id = props.place_id || props.id || `place_${idx}_${fLat}_${fLon}`;
      const name = getPlaceDisplayName(props);
      return {
        id,
        name,
        address: props.address_line2 || props.formatted || props.street || '',
        categories: props.categories || [],
        lat: fLat,
        lon: fLon,
        distance: props.distance ? props.distance / 1000 : undefined,
        rating: typeof props.rating === 'number' ? props.rating : undefined,
        relevanceScore: props.relevanceScore || 80,
      } as Place;
    });
    void saveTilePlaces(keyObj.lat, keyObj.lng, keyObj.radiusMeters || 10000, placesToCache);
  }

  return data;
};

export function useDiscoverPlaces() {
  const { position, cityName: resolvedCityName } = useLocation();
  const { planningState } = usePlanningMode();
  const manualDestination = planningState.isPlanning ? planningState.destination : null;
  const { user, userProfile, loading: authLoading } = useAuth();
  const policy = usePlaceFeedPolicy();
  const { favorites } = useFavorites();

  const userLocation = useMemo(() => {
    if (manualDestination && Number.isFinite(manualDestination.lat) && Number.isFinite(manualDestination.lng)) {
      return { lat: manualDestination.lat, lng: manualDestination.lng, rawLat: manualDestination.lat, rawLng: manualDestination.lng };
    }
    if (!position) return null;
    const roundedLat = Math.round(position.latitude * 100) / 100;
    const roundedLng = Math.round(position.longitude * 100) / 100;
    return {
      lat: roundedLat,
      lng: roundedLng,
      rawLat: position.latitude,
      rawLng: position.longitude,
    };
  }, [position?.latitude, position?.longitude, manualDestination]);

  const cityName = manualDestination?.city || manualDestination?.name || resolvedCityName || 'Aktueller Standort';

  const [activeCategory, setActiveCategory] = useState<string[]>([]);
  const [maxDistance, setMaxDistance] = useState<number | null>(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [communityActivities, setCommunityActivities] = useState<Activity[]>([]);
  const [isCommunityLoading, setIsCommunityLoading] = useState(false);

  const [searchResults, setSearchResults] = useState<Place[]>([]);
  const [isSearchingNetwork, setIsSearchingNetwork] = useState(false);

  // Veralteten Cache im Hintergrund aufräumen
  useEffect(() => {
    void pruneExpiredCache();
  }, []);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Hybride Suche (Erst Cache durchsuchen, bei Bedarf API-Abfrage nachladen)
  useEffect(() => {
    if (!debouncedSearchQuery.trim() || !userLocation) {
      setSearchResults([]);
      return;
    }

    let isMounted = true;
    const performSearch = async () => {
      // 1. Erst lokalen Cache durchsuchen
      const localMatches = await searchCachedPlaces(
        debouncedSearchQuery,
        userLocation.lat,
        userLocation.lng,
        maxDistance
      );

      if (!isMounted) return;
      setSearchResults(localMatches);

      const catalog = await loadSpotCatalog(userProfile?.uid, {
        lat: userLocation.lat, lng: userLocation.lng, radiusMeters: (maxDistance ?? 100) * 1000,
        searchText: debouncedSearchQuery, queryLimit: 1000,
      });
      if (!isMounted) return;
      if (catalog) {
        setSearchResults(catalog.features.map(feature => ({
          ...feature.properties, id: feature.properties.place_id,
          distance: feature.properties.distance / 1000,
        })));
        setIsSearchingNetwork(false);
        return;
      }

      // 2. Falls weniger als 5 lokale Treffer existieren, gezielt Geoapify-Suche aufrufen
      if (localMatches.length < 5) {
        setIsSearchingNetwork(true);
        try {
          const { searchTextPlaces } = await import('@/lib/geoapify');
          const onlinePlaces = await searchTextPlaces(
            debouncedSearchQuery,
            userLocation.lat,
            userLocation.lng
          );

          if (!isMounted) return;
          if (onlinePlaces && onlinePlaces.length > 0) {
            void saveTilePlaces(userLocation.lat, userLocation.lng, (maxDistance || 10) * 1000, onlinePlaces);
            const combinedMap = new Map<string, Place>();
            [...localMatches, ...onlinePlaces].forEach(p => combinedMap.set(p.id, p));
            setSearchResults(Array.from(combinedMap.values()));
          }
        } catch (e) {
          if (process.env.NODE_ENV === 'development') {
            console.warn('[SEARCH NETWORK FALLBACK FAILED]', e);
          }
        } finally {
          if (isMounted) setIsSearchingNetwork(false);
        }
      }
    };

    void performSearch();

    return () => {
      isMounted = false;
    };
  }, [debouncedSearchQuery, userLocation, maxDistance, userProfile?.uid]);

  // Subscribe to Firestore Community Activities
  useEffect(() => {
    if (authLoading || !user?.uid || !userProfile || userProfile.onboardingCompleted === false) {
      setCommunityActivities([]);
      setIsCommunityLoading(false);
      return;
    }
    setIsCommunityLoading(true);
    const unsubscribe = subscribeCommunityActivities(
      (activities) => {
        setCommunityActivities(activities);
        setIsCommunityLoading(false);
      },
      (_err) => {
        setIsCommunityLoading(false);
      }
    );
    return () => unsubscribe();
  }, [authLoading, user?.uid, userProfile?.onboardingCompleted]);

  const radiusMeters = (maxDistance || 10) * 1000;

  const getKey = (pageIndex: number, previousPageData: any) => {
    if (authLoading || !user?.uid || !userProfile || userProfile.onboardingCompleted === false) return null;
    if (!userLocation) return null;
    if (previousPageData?._catalog) {
      if (!previousPageData._catalogHasMore) return null;
      return { ...previousPageData._catalogQuery, offset: previousPageData._catalogNextOffset, pageIndex };
    }

    if (previousPageData) {
      const firstPage = previousPageData;
      if (firstPage?._fromCache) return null; // Keine Paginierung, wenn Seite 0 bereits aus dem Cache kam!
      if (!firstPage?.features || firstPage.features.length === 0) return null;
    }

    if (pageIndex === 0) {
      return {
        type: 'multi_fetch_discovery',
        lat: userLocation.lat,
        lng: userLocation.lng,
        radiusMeters,
        pageIndex,
        uid: userProfile?.uid,
      };
    }

    const allCategories = "entertainment,leisure,sport,tourism,catering,adult.nightclub";
    const offset = 90 + (pageIndex - 1) * 50;
    if (offset > 500) return null;
    return { type: 'geoapify', categories: allCategories, offset, pageIndex, lat: userLocation.lat, lng: userLocation.lng, radiusMeters, uid: userProfile?.uid };
  };

  const { data, isValidating, error } = useSWRInfinite(getKey, multiFetcher, {
    revalidateFirstPage: false,
    dedupingInterval: 300000,
  });

  // Extract raw parsed Places from SWR
  const rawPlaces = useMemo<Place[]>(() => {
    if (!data) return [];
    return data.flatMap((page: any) => (page.features || []).map((f: any, idx: number) => {
      const props = f.properties || f;
      const lat = f.geometry?.coordinates?.[1] ?? props.lat;
      const lon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
      const id = props.place_id || props.id || `place_${idx}_${lat}_${lon}`;
      const name = getPlaceDisplayName(props);
      const distance = getDiscoveryDistanceKm(f, userLocation, page._fromCache);

      return {
        id,
        name,
        address: props.address || props.address_line2 || props.formatted || props.street || f.address || '',
        categories: props.categories || f.categories || (props.category ? [props.category] : []),
        lat,
        lon,
        distance,
        rating: typeof props.rating === 'number' ? props.rating : undefined,
        relevanceScore: props.relevanceScore || f.relevanceScore || 80,
      } as Place;
    }));
  }, [data, userLocation]);

  // Apply hidden entity filtering, name search, and distance constraints
  const visiblePlaces = useMemo<Place[]>(() => {
    const baseList = debouncedSearchQuery.trim() ? [...rawPlaces, ...searchResults] : rawPlaces;

    let filtered = baseList.filter((place) => {
      if (!policy.isVisible(place) || !isUsableDiscoveryPlace(place)) return false;
      if (userProfile?.hiddenEntityIds?.includes(place.id)) return false;
      if (!debouncedSearchQuery) return true;
      const rawName = place.name;
      const nameStr = typeof rawName === 'string'
        ? rawName
        : (rawName && typeof rawName === 'object'
          ? ((rawName as any).de || (rawName as any).en || '')
          : String(rawName || ''));
      const addrStr = place.address || '';
      const q = debouncedSearchQuery.toLowerCase();
      return nameStr.toLowerCase().includes(q) || addrStr.toLowerCase().includes(q);
    });

    const effectiveMaxDistance = maxDistance !== null ? maxDistance : 100;
    filtered = filtered.filter((place) => place.distance === undefined || place.distance === null || place.distance <= effectiveMaxDistance);

    const uniqueMap = new Map<string, Place>();
    filtered.forEach((p, idx) => {
      const key = p.id || `${p.name}_${p.lat}_${p.lon}_${idx}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, p);
      }
    });

    return Array.from(uniqueMap.values()).map(place => ({ ...policy.applyEditorialPolicy(place), name: getPlaceDisplayName(place), categories: normalizePlaceCategories(place.categories) }));
  }, [rawPlaces, searchResults, userProfile, debouncedSearchQuery, maxDistance, policy.ready, policy.policies]);

  const finalFeedPlaces = useMemo<Place[]>(() => {
    return visiblePlaces;
  }, [visiblePlaces]);

  return {
    places: finalFeedPlaces,
    rawPlaces,
    visiblePlaces,
    communityActivities: communityActivities.filter(policy.isVisible),
    userLocation,
    cityName,
    maxDistance,
    setMaxDistance,
    searchQuery,
    setSearchQuery,
    activeCategory,
    setActiveCategory,
    isLoading: (!!userLocation && !data && !error && searchResults.length === 0) || isCommunityLoading || isSearchingNetwork,
    error,
  };
}

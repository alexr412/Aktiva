'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import type { Place, Activity } from '@/lib/types';
import type { MapLayerVisibility, MapMarkerItem, SelectedMapEntity } from './map-types';
import type { NearbyFriend } from '@/hooks/use-friend-radar';
import { useAuth } from '@/hooks/use-auth';
import { useActivePremium } from '@/hooks/use-active-premium';
import { useToast } from '@/hooks/use-toast';
import { useFriendRadar } from '@/hooks/use-friend-radar';
import { useFavorites } from '@/contexts/favorites-context';
import {
  parsePlaceMarkers,
  parseActivityMarkers,
  createRadiusCircleGeoJSON,
  createFriendsGeoJSON,
  applyGridOffset,
  isValidCoordinate,
  createPlacePopupHTML,
  createActivityPopupHTML,
  createFriendPopupHTML,
  getActivityJoinState,
  neutralizeBrokenRoadShieldLayers,
  neutralizedRoadShieldLayers,
  applySoftPastelBasemapStyle,
  handleOptionalMissingImage,
} from './map-marker-data';
import { getFirstName, normalizePrecisionMeters, formatDistanceBucketText } from '@/lib/radar-types';
import {
  tryAcquireActivityActionLock,
  setActivityActionStatus,
  getActivityActionStatus,
} from '@/lib/activity-action-state';
import { MapControls } from './map-controls';
import type { SpotCategoryFilter } from './map-layer-toggle';
import { MapResultPanel } from './map-result-panel';
import { MapResultSheet } from './map-result-sheet';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_MAP_STYLE_URL, prepareMapStyle } from './map-style';
import { MapPointMarkers } from './map-point-markers';

export type MapStatus = 'loading' | 'ready' | 'error';

const SPOT_OVERVIEW_ZOOM = 14.5;

export interface ActivaMapProps {
  places: Place[];
  communityActivities: Activity[];
  nearbyFriends?: NearbyFriend[];
  userLocation: { lat: number; lng: number } | null;
  deviceLocation: { lat: number; lng: number } | null;
  onChooseLocation: () => void;
  maxDistance: number | null;
  planningDestination?: { lat: number; lng: number; name?: string; city?: string } | null;
  language?: 'de' | 'en';
  isMobile?: boolean;
  selectedEntity: SelectedMapEntity;
  onSelectEntity: (entity: SelectedMapEntity) => void;
  onCreateActivity?: (place: Place) => void;
  onJoinActivity?: (activity: Activity) => Promise<any>;
  onPlaceSelect?: (place: Place) => void;
  onActivitySelect?: (activity: Activity) => void;
  checkIsFavoriteProp?: (placeId: string) => boolean;
  onToggleFavorite?: (place: Place) => void;
}


export { neutralizedRoadShieldLayers, neutralizeBrokenRoadShieldLayers };

export function ActivaMap({
  places,
  communityActivities,
  nearbyFriends = [],
  userLocation,
  deviceLocation,
  onChooseLocation,
  maxDistance,
  planningDestination,
  language = 'de',
  isMobile = false,
  selectedEntity,
  onSelectEntity,
  onCreateActivity,
  onJoinActivity,
  onPlaceSelect,
  onActivitySelect,
  checkIsFavoriteProp,
  onToggleFavorite,
}: ActivaMapProps) {
  const router = useRouter();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const friendHTMLMarkersRef = useRef<maplibregl.Marker[]>([]);
  const activePopupRef = useRef<maplibregl.Popup | null>(null);
  const nearbyFriendsRef = useRef<NearbyFriend[]>([]);
  const styleDataHandlerRef = useRef<(() => void) | null>(null);
  const isMobileRef = useRef(isMobile);

  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);

  useEffect(() => {
    nearbyFriendsRef.current = nearbyFriends;
  }, [nearbyFriends]);

  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [mapError, setMapError] = useState<string | null>(null);

  const isMapLoaded = mapStatus === 'ready';

  // Layer visibility state & Spot category filter state
  const [layers, setLayers] = useState<MapLayerVisibility>({
    places: true,
    activities: true,
    friends: false,
  });
  const [selectedSpotCategory, setSelectedSpotCategory] = useState<SpotCategoryFilter>('all');

  const { user, userProfile } = useAuth();
  const { isPremium, isOrganizer } = useActivePremium(userProfile);
  const hasRadarAccess = isPremium || isOrganizer;
  const { enabled: radarEnabled } = useFriendRadar();
  const { toast } = useToast();

  let checkIsFavorite = checkIsFavoriteProp || ((_id: string) => false);
  let toggleFavorite = onToggleFavorite || ((_place: Place) => {});
  try {
    const favs = useFavorites();
    if (!checkIsFavoriteProp) checkIsFavorite = favs.checkIsFavorite;
    if (!onToggleFavorite) {
      toggleFavorite = (p: Place) => {
        if (favs.checkIsFavorite(p.id)) {
          favs.removeFavorite(p.id);
        } else {
          favs.addFavorite(p);
        }
      };
    }
  } catch (e) {
    // Fallback if rendered outside FavoritesProvider
  }

  // Stable Callback & Data Refs for MapLibre Click Handlers
  const onSelectEntityRef = useRef(onSelectEntity);
  useEffect(() => { onSelectEntityRef.current = onSelectEntity; }, [onSelectEntity]);

  const checkIsFavoriteRef = useRef(checkIsFavorite);
  useEffect(() => { checkIsFavoriteRef.current = checkIsFavorite; }, [checkIsFavorite]);

  const toggleFavoriteRef = useRef(toggleFavorite);
  useEffect(() => { toggleFavoriteRef.current = toggleFavorite; }, [toggleFavorite]);

  const languageRef = useRef(language);
  useEffect(() => { languageRef.current = language; }, [language]);

  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);

  const onJoinActivityRef = useRef(onJoinActivity);
  useEffect(() => { onJoinActivityRef.current = onJoinActivity; }, [onJoinActivity]);

  const routerRef = useRef(router);
  useEffect(() => { routerRef.current = router; }, [router]);

  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; }, [toast]);

  const placeFavoriteLocksRef = useRef<Set<string>>(new Set());

  const prevRadiusGeoJsonStrRef = useRef<string>('');
  const prevFriendsGeoJsonStrRef = useRef<string>('');

  useEffect(() => {
    if (hasRadarAccess && radarEnabled) {
      setLayers((prev) => ({ ...prev, friends: true }));
    } else {
      setLayers((prev) => ({ ...prev, friends: false }));
    }
  }, [hasRadarAccess, radarEnabled]);

  const handleToggleLayer = (layerKey: keyof MapLayerVisibility) => {
    if (layerKey === 'friends') {
      if (!hasRadarAccess) {
        toast({
          variant: 'destructive',
          title: language === 'de' ? 'Zugriff verweigert' : 'Access Denied',
          description: language === 'de'
            ? 'Freunde-Radar erfordert Premium- oder Organizer-Zugriff.'
            : 'Friends Radar requires Premium or Organizer access.'
        });
        return;
      }
      if (!radarEnabled) {
        toast({
          title: language === 'de' ? 'Radar inaktiv' : 'Radar Inactive',
          description: language === 'de'
            ? 'Bitte aktiviere den Freunde-Radar in deinen Einstellungen.'
            : 'Please enable Friends Radar in your settings.'
        });
        return;
      }
    }
    setLayers((prev) => ({ ...prev, [layerKey]: !prev[layerKey] }));
  };

  const destination = planningDestination && isValidCoordinate(planningDestination.lat, planningDestination.lng)
    ? planningDestination : null;
  const searchLocation = destination ?? (userLocation && isValidCoordinate(userLocation.lat, userLocation.lng) ? userLocation : null);
  const searchLat = searchLocation?.lat;
  const searchLng = searchLocation?.lng;
  const deviceLat = deviceLocation?.lat;
  const deviceLng = deviceLocation?.lng;
  const effectiveCenter: [number, number] = [searchLng ?? 10.4515, searchLat ?? 51.1657];

  // 1. Initialize MapLibre GL Map Client-Only
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!mapContainerRef.current) return;
    const container = mapContainerRef.current;

    // Resolve Style URL: use NEXT_PUBLIC_MAP_STYLE_URL if configured, otherwise fallback to OpenFreeMap Positron
    const fallbackStyleUrl = DEFAULT_MAP_STYLE_URL;
    const styleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL || fallbackStyleUrl;

    let map: maplibregl.Map | null = null;
    let resizeFrame: number | null = null;
    let isReady = false;
    let hasRetriedDefaultStyle = false;
    let activeStyleUrl = styleUrl;
    const styleOptions = {
      diff: false,
      transformStyle: (_previous: maplibregl.StyleSpecification | undefined, next: maplibregl.StyleSpecification) => prepareMapStyle(next),
    };

    // ResizeObserver for responsive container resizing with requestAnimationFrame debouncing
    const observer = new ResizeObserver(() => {
      if (resizeFrame !== null) {
        cancelAnimationFrame(resizeFrame);
      }
      resizeFrame = requestAnimationFrame(() => {
        if (mapInstanceRef.current && container.clientWidth > 0 && container.clientHeight > 0) {
          try {
            mapInstanceRef.current.resize();
          } catch {}
        }
        resizeFrame = null;
      });
    });

    try {
      observer.observe(container);

      // The explicit URL lets Next emit the v6 worker as a versioned same-origin asset.
      maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());
      map = new maplibregl.Map({
        container: container,
        style: styleUrl,
        transformStyle: styleOptions.transformStyle,
        center: effectiveCenter,
        zoom: SPOT_OVERVIEW_ZOOM,
        attributionControl: false,
      });

      mapInstanceRef.current = map;

      const handleStyleData = () => {
        if (!map) return;
        applySoftPastelBasemapStyle(map);
        neutralizeBrokenRoadShieldLayers(map);
      };
      styleDataHandlerRef.current = handleStyleData;

      const handleMissingImage = (id: string) => {
        if (!map) return;
        handleOptionalMissingImage(map, { id });
      };

      map.on('styledata', handleStyleData);
      map.setMissingStyleImageResolver(handleMissingImage);

      map.on('load', () => {
        const activeMap = map;
        if (!activeMap) return;
        applySoftPastelBasemapStyle(activeMap);
        neutralizeBrokenRoadShieldLayers(activeMap);
        isReady = true;
        setMapStatus('ready');
        setMapError(null);

        // Add Attribution Control
        activeMap.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

        activeMap.addSource('radius-source', {
          type: 'geojson',
          data: createRadiusCircleGeoJSON(effectiveCenter[1], effectiveCenter[0], maxDistance || 10),
        });

        // Friends Native Source
        activeMap.addSource('friends-source', {
          type: 'geojson',
          data: createFriendsGeoJSON([]),
        });

        // Friends Area Layer (Polygons for 2.0 km uncertainty grid cells)
        activeMap.addLayer({
          id: 'friends-area',
          type: 'fill',
          source: 'friends-source',
          filter: ['==', ['get', 'type'], 'friend-area'],
          paint: {
            'fill-color': '#2563eb', // Blue indicator
            'fill-opacity': 0.12,
          },
        });

        activeMap.addLayer({
          id: 'friends-area-stroke',
          type: 'line',
          source: 'friends-source',
          filter: ['==', ['get', 'type'], 'friend-area'],
          paint: {
            'line-color': '#2563eb',
            'line-width': 1.5,
            'line-dasharray': [2, 2],
          },
        });

        // Friends Point Layer (Circle representing center of cells - transparent to avoid duplicate visual marker)
        activeMap.addLayer({
          id: 'friends-point',
          type: 'circle',
          source: 'friends-source',
          filter: ['==', ['get', 'type'], 'friend-point'],
          paint: {
            'circle-color': '#2563eb',
            'circle-radius': 4,
            'circle-stroke-width': 0,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0,
          },
        });

        // Friends Point Label Symbol Layer (Disabled/Empty text to prevent duplicate rendering with HTML Avatar markers)
        activeMap.addLayer({
          id: 'friends-point-label',
          type: 'symbol',
          source: 'friends-source',
          filter: ['==', ['get', 'type'], 'friend-point'],
          layout: {
            'text-field': '',
            'text-allow-overlap': true,
            'text-ignore-placement': true,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        });

        // Click handler for friends
        activeMap.on('click', 'friends-point', (e) => {
          const feature = e.features?.[0];
          if (feature?.properties?.userId) {
            const friend = nearbyFriendsRef.current.find((f) => f.userId === feature.properties.userId);
            if (friend) {
              onSelectEntity({ id: friend.userId, type: 'friend', data: friend });
            }
          }
        });
        activeMap.on('mouseenter', 'friends-point', () => (activeMap.getCanvas().style.cursor = 'pointer'));
        activeMap.on('mouseleave', 'friends-point', () => (activeMap.getCanvas().style.cursor = ''));

        if (activeMap.getLayer('friends-area')) activeMap.moveLayer('friends-area');
        if (activeMap.getLayer('friends-area-stroke')) activeMap.moveLayer('friends-area-stroke');
        if (activeMap.getLayer('friends-point')) activeMap.moveLayer('friends-point');
        if (activeMap.getLayer('friends-point-label')) activeMap.moveLayer('friends-point-label');

        if (container.clientWidth > 0 && container.clientHeight > 0) {
          activeMap.resize();
        }
      });

      map.on('error', (e) => {
        if (isReady) {
          // Non-fatal runtime errors post-load (e.g. tile 404, missing optional image) are logged as warnings and DO NOT unmount map
          console.warn('[ActivaMap] Non-fatal runtime map event:', e.error?.message || e);
          return;
        }
        const requestError = e.error as Error & { status?: number; url?: string };
        const status = requestError?.status;
        const failedStyleRequest = requestError?.url === activeStyleUrl;
        if (!hasRetriedDefaultStyle && styleUrl !== fallbackStyleUrl
          && (failedStyleRequest || status === 401 || status === 403)) {
          hasRetriedDefaultStyle = true;
          activeStyleUrl = fallbackStyleUrl;
          // A failed style never emits style.load. Clear it without a transform first,
          // otherwise MapLibre defers the replacement forever while waiting for it.
          map?.setStyle(null, { diff: false, transformStyle: undefined });
          map?.setStyle(fallbackStyleUrl, styleOptions);
          return;
        }
        if (failedStyleRequest) {
          setMapStatus('error');
          setMapError(languageRef.current === 'de'
            ? 'Die Karte konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.'
            : 'The map could not be loaded. Check your connection and try again.');
        }
        console.error('[ActivaMap] Map load error:', e.error?.message || e);
      });
    } catch (err: any) {
      console.error('[ActivaMap] Initialization exception:', err);
      setMapStatus('error');
      setMapError(err?.message || (language === 'de' ? 'Fehler beim Initialisieren der Karte' : 'Error initializing MapLibre GL'));
    }

    return () => {
      observer.disconnect();
      if (resizeFrame !== null) {
        cancelAnimationFrame(resizeFrame);
      }

      friendHTMLMarkersRef.current.forEach((m) => m.remove());
      friendHTMLMarkersRef.current = [];
      if (activePopupRef.current) {
        activePopupRef.current.remove();
      }
      if (mapInstanceRef.current) {
        try {
          if (styleDataHandlerRef.current) {
            mapInstanceRef.current.off('styledata', styleDataHandlerRef.current);
          }
        } catch {}
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded || searchLat == null || searchLng == null) return;
    map.jumpTo({ center: [searchLng, searchLat] });
  }, [isMapLoaded, searchLat, searchLng]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded || deviceLat == null || deviceLng == null) return;

    const element = document.createElement('div');
    element.className = 'pointer-events-none z-10 rounded-full bg-blue-500/20 p-1.5';
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', language === 'de' ? 'Dein Standort' : 'Your location');

    const dot = document.createElement('div');
    dot.className = 'size-4 rounded-full border-[2.5px] border-white bg-blue-600 shadow-md';
    const label = document.createElement('span');
    label.className = 'absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-blue-950 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white shadow';
    label.textContent = language === 'de' ? 'Du' : 'You';
    element.append(dot, label);

    const marker = new maplibregl.Marker({ element }).setLngLat([deviceLng, deviceLat]).addTo(map);
    return () => { marker.remove(); };
  }, [isMapLoaded, deviceLat, deviceLng, language]);

  // Apply category filters before creating the interactive map markers.
  const filteredPlaces = useMemo(() => {
    if (!layers.places) return [];
    if (!Array.isArray(places)) return [];
    if (selectedSpotCategory === 'all') return places;

    return places.filter((p) => {
      if (!p) return false;
      const catsList = Array.isArray(p.categories)
        ? p.categories
        : (typeof p.categories === 'string' ? [p.categories] : []);
      const catStr = [...catsList, p.category || '', (p as any).primaryCategory || ''].map((c) => String(c || '').toLowerCase()).join(' ');

      if (selectedSpotCategory === 'gastronomie') {
        return /catering|restaurant|food|caf[eé]|bar|dining|gastronomy|bakery|pub|commercial|fast_food|bistro|coffee/.test(catStr);
      }
      if (selectedSpotCategory === 'sport') {
        return /sport|fitness|gym|swimming|climbing|stadium|sports_centre|bouldering|active|leisure|playground/.test(catStr);
      }
      if (selectedSpotCategory === 'kultur') {
        return /museum|historic|landmark|building|memorial|monument|architecture|tourism|sightseeing|attraction/.test(catStr);
      }
      if (selectedSpotCategory === 'entertainment') {
        return /entertainment|leisure|culture|event|arts|theater|cinema|nightlife|attraction|club|bowling/.test(catStr);
      }
      if (selectedSpotCategory === 'natur') {
        return /park|nature|outdoor|garden|beach|forest|lake|playground|recreation|camping/.test(catStr);
      }
      return true;
    });
  }, [places, layers.places, selectedSpotCategory]);

  const pointMarkers = useMemo(() => [
    ...parsePlaceMarkers(filteredPlaces),
    ...parseActivityMarkers(layers.activities ? communityActivities : []),
  ], [filteredPlaces, layers.activities, communityActivities]);

  const handlePointSelect = (item: MapMarkerItem) => {
    onSelectEntity({ id: item.id, type: item.type, data: item.rawItem });
  };

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded) return;

    // Clear old HTML friend markers with explicit DOM element removal
    friendHTMLMarkersRef.current.forEach((m) => {
      try {
        m.getElement()?.remove();
        m.remove();
      } catch {}
    });
    friendHTMLMarkersRef.current = [];

    // Update Radius Source
    const radSource = map.getSource('radius-source') as maplibregl.GeoJSONSource;
    if (radSource) {
      const radiusGeoJson = createRadiusCircleGeoJSON(effectiveCenter[1], effectiveCenter[0], maxDistance || 10);
      const radiusGeoJsonStr = JSON.stringify(radiusGeoJson);
      if (radiusGeoJsonStr !== prevRadiusGeoJsonStrRef.current) {
        prevRadiusGeoJsonStrRef.current = radiusGeoJsonStr;
        radSource.setData(radiusGeoJson);
      }
    }

    // Update Friends Source
    const friendsSource = map.getSource('friends-source') as maplibregl.GeoJSONSource;
    if (friendsSource) {
      const parsedFriends = layers.friends ? nearbyFriends : [];
      const geoJsonData = createFriendsGeoJSON(parsedFriends);
      const geoJsonStr = JSON.stringify(geoJsonData);

      if (geoJsonStr !== prevFriendsGeoJsonStrRef.current) {
        prevFriendsGeoJsonStrRef.current = geoJsonStr;
        friendsSource.setData(geoJsonData);

        const isDebugMode = process.env.NODE_ENV !== 'production' || (typeof window !== 'undefined' && ((window as any).NEXT_PUBLIC_MAP_DEBUG === 'true' || (window as any).NEXT_PUBLIC_RADAR_DEBUG === 'true'));
        if (isDebugMode) {
          console.log('[FRIEND MAP SOURCE]', {
            friendCount: nearbyFriends.length,
            geoJson: geoJsonData,
            sourceExists: Boolean(friendsSource)
          });
        }

        if (map.getLayer('friends-area')) map.moveLayer('friends-area');
        if (map.getLayer('friends-area-stroke')) map.moveLayer('friends-area-stroke');
        if (map.getLayer('friends-point')) map.moveLayer('friends-point');
        if (map.getLayer('friends-point-label')) map.moveLayer('friends-point-label');

        if (isDebugMode) {
          setTimeout(() => {
            if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
              console.log('[FRIEND MAP RENDERED]', {
                features: mapInstanceRef.current.queryRenderedFeatures({
                  layers: ['friends-point']
                })
              });
            }
          }, 100);
        }
      }

      // Render interactive HTML markers for friends
      if (layers.friends) {
        const positionedFriends = applyGridOffset(nearbyFriends);
        positionedFriends.forEach(({ friend, renderLat, renderLng }) => {
          if (!isValidCoordinate(renderLat, renderLng)) return;

          const el = document.createElement('div');
          el.className = 'friend-map-marker group cursor-pointer flex flex-col items-center z-50 transition-transform hover:scale-110';

          const firstName = getFirstName(friend.displayName, friend.username);
          const fullName = friend.displayName || friend.username;
          const initial = (fullName || '?').substring(0, 1).toUpperCase();
          const distText = formatDistanceBucketText(friend.distanceBucket, languageRef.current);
          const precMeters = normalizePrecisionMeters(friend);

          el.innerHTML = `
            <div class="w-10 h-10 rounded-full border-2 border-white ring-2 ring-blue-600 shadow-xl bg-blue-600 flex items-center justify-center overflow-hidden">
              ${friend.avatarUrl
                ? `<img src="${friend.avatarUrl}" class="w-full h-full object-cover rounded-full" alt="${firstName}" />`
                : `<span class="text-white text-sm font-black">${initial}</span>`}
            </div>
            <div class="mt-1 bg-slate-900/90 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-lg backdrop-blur-sm flex items-center gap-1 border border-white/20 whitespace-nowrap">
              <span>${firstName}</span>
            </div>
          `;

          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (onSelectEntityRef.current) {
              onSelectEntityRef.current({ id: friend.userId, type: 'friend', data: friend });
            }

            if (isValidCoordinate(renderLat, renderLng)) {
              map.easeTo({
                center: [renderLng, renderLat],
                padding: isMobileRef.current
                  ? { top: 60, bottom: 340, left: 20, right: 20 }
                  : { top: 40, bottom: 40, left: 40, right: 420 },
                duration: 300,
              });
            }
          });

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([renderLng, renderLat])
            .addTo(map);

          friendHTMLMarkersRef.current.push(marker);
        });
      }
    }
  }, [layers.friends, nearbyFriends, isMapLoaded, searchLat, searchLng, maxDistance]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded || !selectedEntity || selectedEntity.type === 'friend') return;

    const point = selectedEntity.type === 'place'
      ? parsePlaceMarkers([selectedEntity.data as Place])[0]
      : parseActivityMarkers([selectedEntity.data as Activity])[0];
    if (!point) return;

    map.easeTo({
      center: [point.lon, point.lat],
      zoom: Math.max(map.getZoom(), 14),
      padding: isMobile
        ? { top: 60, bottom: 340, left: 20, right: 20 }
        : { top: 40, bottom: 40, left: 40, right: 420 },
      duration: 300,
    });
  }, [isMapLoaded, selectedEntity, isMobile]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded || selectedEntity?.type !== 'friend') return;

    const friend = selectedEntity.data as NearbyFriend;
    const lat = friend.approximateLatitude;
    const lon = friend.approximateLongitude;
    if (!isValidCoordinate(lat, lon)) return;

    const element = document.createElement('div');
    element.className = 'w-9 h-9 bg-blue-600 border-2 border-white rounded-full shadow-2xl flex items-center justify-center animate-pulse';
    if (friend.avatarUrl) {
      const avatar = document.createElement('img');
      avatar.src = friend.avatarUrl;
      avatar.alt = '';
      avatar.className = 'w-full h-full rounded-full object-cover';
      element.append(avatar);
    } else {
      const initial = document.createElement('span');
      initial.className = 'text-white text-xs font-black';
      initial.textContent = (friend.displayName || friend.username || '?').slice(0, 1).toUpperCase();
      element.append(initial);
    }

    const marker = new maplibregl.Marker({ element }).setLngLat([lon, lat]).addTo(map);
    map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 14) });
    return () => { marker.remove(); };
  }, [isMapLoaded, selectedEntity]);

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn();
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut();
  const handleRecenterSearch = () => {
    mapInstanceRef.current?.flyTo({ center: effectiveCenter, zoom: SPOT_OVERVIEW_ZOOM, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
  };
  const handleRecenter = () => {
    if (deviceLocation) {
      mapInstanceRef.current?.flyTo({ center: [deviceLocation.lng, deviceLocation.lat], zoom: 15, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    } else if (searchLocation) {
      handleRecenterSearch();
    } else {
      onChooseLocation();
    }
  };

  if (mapStatus === 'error' && !isMapLoaded) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-neutral-900">
        <AlertTriangle className="h-10 w-10 text-rose-500 mb-3" />
        <h3 className="text-base font-black text-slate-800 dark:text-neutral-200">
          {language === 'de' ? 'Kartenfehler' : 'Map Error'}
        </h3>
        <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 max-w-sm">
          {mapError || (language === 'de' ? 'Kartendaten konnten nicht geladen werden.' : 'Failed to load map data.')}
        </p>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()} className="mt-4">
          {language === 'de' ? 'Erneut versuchen' : 'Try again'}
        </Button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Loading Overlay */}
      {mapStatus === 'loading' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-50/90 dark:bg-neutral-900/90 backdrop-blur-sm transition-opacity duration-300">
          <div className="relative w-8 h-8 animate-pulse mb-2">
            <Image src="/assets/logo-heart.png" alt="Activa" fill sizes="32px" className="object-contain" />
          </div>
          <span className="text-xs font-bold text-slate-600 dark:text-neutral-400">
            {language === 'de' ? 'Karte wird geladen...' : 'Loading map...'}
          </span>
        </div>
      )}

      {/* Map Container */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />
      {isMapLoaded && mapInstanceRef.current && (
        <MapPointMarkers
          map={mapInstanceRef.current}
          items={pointMarkers}
          language={language}
          selectedEntity={selectedEntity}
          onChoose={handlePointSelect}
        />
      )}

      {/* Floating Map Controls & Layer Toggles */}
      <MapControls
        layers={layers}
        onToggleLayer={handleToggleLayer}
        selectedSpotCategory={selectedSpotCategory}
        onSelectSpotCategory={(cat) => setSelectedSpotCategory(cat)}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onRecenter={handleRecenter}
        onRecenterDestination={destination && deviceLocation ? handleRecenterSearch : undefined}
        language={language}
        hasDeviceLocation={!!deviceLocation}
        hasSearchLocation={!!searchLocation}
        hasRadarAccess={hasRadarAccess}
      />

      {/* Desktop Side Panel */}
      {!isMobile && selectedEntity && (
        <MapResultPanel
          selectedEntity={selectedEntity}
          onClose={() => onSelectEntity(null)}
          onCreateActivity={onCreateActivity}
          onJoinActivity={onJoinActivity}
          onViewDetails={(ent) => {
            if (ent && ent.type === 'place') {
              onPlaceSelect?.(ent.data as Place);
            } else if (ent && ent.type === 'activity') {
              onActivitySelect?.(ent.data as Activity);
            }
          }}
          isFavorite={selectedEntity.type === 'place' ? checkIsFavorite(selectedEntity.id) : false}
          onToggleFavorite={onToggleFavorite}
          userLocation={userLocation}
          language={language}
          className="absolute top-0 right-0 bottom-0"
          isLocationCurrent={selectedEntity.type === 'friend' ? ((selectedEntity.data as any)?.isLocationCurrent !== false && nearbyFriends.some(f => f.userId === selectedEntity.id)) : true}
        />
      )}

      {/* Mobile Bottom Sheet */}
      {isMobile && (
        <MapResultSheet
          placesCount={filteredPlaces.length}
          activitiesCount={communityActivities.length}
          places={filteredPlaces}
          activities={communityActivities}
          selectedEntity={selectedEntity}
          onSelectEntity={onSelectEntity}
          onCloseDetails={() => onSelectEntity(null)}
          onCreateActivity={onCreateActivity}
          onJoinActivity={onJoinActivity}
          onViewDetails={(ent) => {
            if (ent && ent.type === 'place') {
              onPlaceSelect?.(ent.data as Place);
            } else if (ent && ent.type === 'activity') {
              onActivitySelect?.(ent.data as Activity);
            }
          }}
          isFavorite={selectedEntity && selectedEntity.type === 'place' ? checkIsFavorite(selectedEntity.id) : false}
          onToggleFavorite={onToggleFavorite}
          userLocation={userLocation}
          language={language}
          isLocationCurrent={selectedEntity && selectedEntity.type === 'friend' ? ((selectedEntity.data as any)?.isLocationCurrent !== false && nearbyFriends.some(f => f.userId === selectedEntity.id)) : true}
        />
      )}
    </div>
  );
}


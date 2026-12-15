'use client';

import { useLocationNoticeOpen } from '@/components/common/LocationGate';

import { DesktopNav } from '@/components/desktop-nav';
import { AppHeader } from '@/components/app-header';
import { DesktopSearchBar } from '@/components/search/DesktopSearchBar';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { CategoryFilters, availableTabs } from '@/components/activa/category-filters';
import { useFeedCategoryVisibility } from '@/hooks/use-feed-category-visibility';
import { isFeedCategoryHidden } from '@/lib/feed-category-visibility';
import { ActivaPulseHero } from '@/components/activa/activa-pulse-hero';
import { translateAppString, ACTIVITY_EXPIRY_THRESHOLD_MS, isActivityRoomOpen } from '@/lib/tag-config';
import { PlaceDetails } from '@/components/activa/place-details';
import { PlaceCard } from '@/components/activa/place-card';
import { AdCard } from '@/components/activa/ad-card';
import { deriveFeedDisplayItems } from '@/lib/feed-ads';
import { FeedSortSelect } from '@/components/activa/feed-sort-select';
import { sortFeedPlaces } from '@/lib/feed-sort';
import { composeDefaultFeed, shouldComposeDefaultFeed } from '@/lib/feed-composition';
import { getPlaceDisplayName, normalizePlaceCategories } from '@/lib/place-semantics';
import { usePlaceFeedPolicy } from '@/contexts/place-feed-policy-context';
import { getBremerhavenSpotRecommendations, mergeSpotRecommendations } from '@/lib/bremerhaven-spot-recommendations';

type DiscoverFeedState =
  | 'initial_loading'
  | 'success_with_results'
  | 'empty_search'
  | 'empty_filters'
  | 'empty_radius'
  | 'empty_generic'
  | 'location_unavailable'
  | 'recoverable_network_error'
  | 'complete_loading_failure';
import { FeaturedPlaceCard } from '@/components/activa/featured-place-card';
import { FeaturedActivityCard } from '@/components/activa/featured-activity-card';
import type { Place, Activity, GeoapifyFeature, UserPreferences, ActivityCategory } from '@/lib/types';
import type { CallableActivityPayload } from '@/features/activities/create/activity-payload';
import { hasPremiumFeature, isPremiumActive } from '@/lib/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from '@/components/ui/dropdown-menu';
import { MapPin, Map as MapIcon, List, Plus, Search, Bookmark, RotateCcw, Lock, Sparkles, Check, Loader2, Crown, MessageSquare, ChevronDown, Globe, X, Compass, Clock, Trophy, TreePine, VolumeX, Heart, Users2 } from 'lucide-react';
import {
  saveTilePlaces,
  searchCachedPlaces,
  pruneExpiredCache,
} from '@/lib/cache/places-cache';
import { Skeleton } from '@/components/ui/skeleton';
import { PlaceCardSkeleton, ActivityCardSkeleton, FeaturedActivityCardSkeleton } from '@/components/activa/card-skeletons';
import spotStyles from '@/components/activa/spot-card.module.css';
import { CreateActivityDialog } from '@/components/activa/create-activity-dialog';
import { ActivityIdeas } from '@/components/activa/activity-ideas';
import type { ActivityIdea } from '@/lib/activity-ideas';
import { AppTutorialProvider, useAppTutorial } from '@/lib/tutorial/tutorial-context';
import { TutorialOverlay } from '@/components/tutorial/TutorialOverlay';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useFriendRadar } from '@/hooks/use-friend-radar';
import type { SelectedMapEntity } from '@/components/map/map-types';
import { createActivity, joinActivity, searchActivitiesBySemanticVector, castActivityVote, votePlace, subscribeCommunityActivities } from '@/lib/firebase/firestore';
import { Button } from '@/components/ui/button';
import { collection, query, where, getDocs, orderBy, limit, startAfter } from "firebase/firestore";
import { watchCachedPlaceMetadata } from '@/lib/firebase/place-metadata-cache';
import { loadSpotCatalog } from '@/lib/firebase/spot-catalog-client';
import { db } from "@/lib/firebase/client";
import { debugLog, debugWarn, debugError } from '@/lib/debug';
import { ActivityListItem } from "@/components/activa/activity-list-item";
import { PremiumUpgradeModal } from '@/components/premium/PremiumUpgradeModal';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { usePlanningMode } from '@/contexts/planning-mode-context';
import { useLocation } from '@/contexts/location-context';
import { useDiscoverLocationName } from '@/hooks/use-discover-location-name';
import { LocationSearchDialog } from '@/components/common/LocationSearchDialog';
import { useFavorites } from '@/contexts/favorites-context';
import useSWRInfinite from 'swr/infinite';
import { applyFilters } from '@/lib/geoapify';
import { DISCOVERY_PAGE_SIZE, fetchDiscoveryPage, getDiscoveryBucketCursors, getDiscoveryDistanceKm } from '@/lib/place-discovery';
import { getFeedLoadAction, observeFeedEnd } from '@/lib/feed-pagination';
import { calculateRelevance, rankPlacesPipeline } from '@/lib/ranking';
import { Slider } from '@/components/ui/slider';
import { cn, formatFirstName } from '@/lib/utils';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { UserBadge } from '@/components/common/UserBadge';
import { calculateDistance } from '@/lib/geo-utils';
import { useLanguage } from '@/hooks/use-language';
import { SearchIntentFilters } from '@/components/search/SearchIntentFilters';
import { type SearchIntent } from '@/lib/search-intent';
import { getPlaceSearchScore, sortPlaceSearchMatches, resolvePlaceSearchIntent } from '@/lib/place-search';
import { toGeocodingFeatures } from '@/lib/geocoding-results';
import { getCachedPlaceQuery, savePlaceQuery, placeQueryKey } from '@/lib/cache/place-query-cache';
import { getFeedCacheKey, getFeedCache, setFeedCache } from '@/lib/feed-cache';
import { trackInteraction } from '@/lib/telemetry';
import { isDuplicate } from '@/lib/duplicate-detector';
import { monitoring } from '@/lib/monitoring';
import { orchestrateFeedPipeline } from '@/features/feed/feed-engine';

const CardSkeleton = () => (
  <div className="w-full overflow-hidden rounded-3xl bg-white shadow-sm flex flex-row p-0 border border-slate-100/50 min-h-[130px]">
    <Skeleton className="w-28 sm:w-32 h-32 rounded-none" />
    <div className="p-4 flex flex-col justify-between flex-1 gap-3">
      <div className="space-y-2">
        <Skeleton className="h-5 w-3/4 rounded-lg" />
        <Skeleton className="h-3 w-1/2 rounded-md" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-4 w-12 rounded-full" />
        <Skeleton className="h-4 w-12 rounded-full" />
      </div>
      <div className="flex justify-between items-center pt-2">
        <Skeleton className="h-8 w-16 rounded-full" />
        <Skeleton className="h-8 w-8 rounded-full" />
      </div>
    </div>
  </div>
);

const PLACES_PER_PAGE = 10;
const FEED_CATEGORY_IDS = availableTabs.map(tab => tab.id);
const QUARANTINE_THRESHOLD = 3;
const ACTIVITY_CATEGORIES: (ActivityCategory | 'Alle')[] = ['Alle', 'Sport', 'Tech', 'Party', 'Kultur', 'Outdoor', 'Gaming', 'Networking', 'Sonstiges'];

const DISTANCE_FILTERS = [
  { label: 'Alle', labelEn: 'All', value: null },
  { label: '< 5km', labelEn: '< 5km', value: 5 },
  { label: '< 10km', labelEn: '< 10km', value: 10 },
  { label: '< 25km', labelEn: '< 25km', value: 25 },
];

const PREMIUM_FILTERS = [
  { id: 'only_open_now', label: 'Jetzt Offen', labelEn: 'Open Now', icon: Clock },
  { id: 'hidden_gems', label: 'Geheimtipps', labelEn: 'Hidden Gems', icon: Compass },
  { id: 'high_rated', label: 'Top Bewertet', labelEn: 'Top Rated', icon: Trophy },
  { id: 'outdoor_only', label: 'Nur Draußen', labelEn: 'Outdoor Only', icon: TreePine },
  { id: 'quiet_places', label: 'Ruhige Orte', labelEn: 'Quiet Places', icon: VolumeX },
  { id: 'date_ideas', label: 'Date Ideen', labelEn: 'Date Ideas', icon: Heart },
  { id: 'group_activities', label: 'Gruppen-Aktivitäten', labelEn: 'Group Activities', icon: Users2 },
];



function HomeContent() {
  const ENABLE_NEW_RANKING_PIPELINE = true;
  const sessionEpochRef = useRef(Date.now());
  const language = useLanguage();
  const discoverFeedRef = useRef<HTMLDivElement>(null);

  const { enabled: radarEnabled, nearbyFriends, complete } = useFriendRadar();

  const TIME_REFRESH_INTERVAL_MS = 60000;
  const [currentTime, setCurrentTime] = useState<number>(Date.now());
  const [isOpenRoomsMode, setIsOpenRoomsMode] = useState(false);
  const [scrollTriggerId, setScrollTriggerId] = useState(0);

  useEffect(() => {
    setCurrentTime(Date.now());
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, TIME_REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (scrollTriggerId > 0 && isOpenRoomsMode) {
      const animId = requestAnimationFrame(() => {
        if (isOpenRoomsMode && discoverFeedRef.current) {
          const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          discoverFeedRef.current.scrollIntoView({
            behavior: isReduced ? 'auto' : 'smooth'
          });
        }
      });
      return () => {
        cancelAnimationFrame(animId);
      };
    }
  }, [scrollTriggerId, isOpenRoomsMode]);
  const { gateState, isLocating, position } = useLocation();
  const locationNoticeOpen = useLocationNoticeOpen();
  const { planningState, exitPlanningMode } = usePlanningMode();
  const manualDestination = planningState.isPlanning ? planningState.destination : null;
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
  const isLocationLoading = !manualDestination && (gateState === 'requesting' || gateState === 'checking' || isLocating);

  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [activityModalPlace, setActivityModalPlace] = useState<Place | 'custom' | null>(null);
  const [presetTitle, setPresetTitle] = useState('');
  const [presetCategory, setPresetCategory] = useState<string | undefined>(undefined);
  const [activeCategory, setActiveCategory] = useState<string[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState("");
  const [searchRevision, setSearchRevision] = useState(0);
  const [searchSource, setSearchSource] = useState<SearchIntent['source']>();
  const [searchRadiusKm, setSearchRadiusKm] = useState<number | null>(null);
  const [requestedActivityIds, setRequestedActivityIds] = useState<Record<string, boolean>>({});
  const [placesMetaMap, setPlacesMetaMap] = useState<Record<string, {
    upvotes: number;
    downvotes: number;
    userVotes: Record<string, 'up' | 'down'>;
    communityScore: number;
    avgRating: number;
    reviewCount: number;
    activityCount: number;
    weightedUpvotes: number;
    weightedDownvotes: number;
  }>>({});
  const [isVotingPlace, setIsVotingPlace] = useState<Record<string, boolean>>({});
  const [isLocationSearchOpen, setIsLocationSearchOpen] = useState(false);
  const [isPremiumUpsellOpen, setIsPremiumUpsellOpen] = useState(false);
  const [preferredMaxDistance, setPreferredMaxDistance] = useState<number | null>(10);
  const maxDistance = searchRadiusKm ?? preferredMaxDistance;
  const setMaxDistance = (value: number | null) => { setSearchRadiusKm(null); setPreferredMaxDistance(value); };
  const [activityCategoryFilter, setActivityCategoryFilter] = useState<ActivityCategory | 'Alle' | 'All'>(language === 'de' ? 'Alle' : 'All');
  const [visibleCount, setVisibleCount] = useState(PLACES_PER_PAGE);
  const [isSearching, setIsSearching] = useState(false);
  const [shouldFilterByName, setShouldFilterByName] = useState(false);
  const [isSwitchingTab, setIsSwitchingTab] = useState(false);
  const [activePremiumFilters, setActivePremiumFilters] = useState<string[]>([]);
  const [communityActivities, setCommunityActivities] = useState<Activity[]>([]);
  const [isCommunityLoading, setIsCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState<Error | null>(null);
  const [communityRetryTrigger, setCommunityRetryTrigger] = useState(0);

  const isOpenNow = (openingHours: string | null | undefined): boolean => {
    if (!openingHours) return false;
    if (openingHours.toLowerCase().includes('24/7')) return true;

    try {
      const now = new Date();
      const dayNames = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
      const currentDay = dayNames[now.getDay()];
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const parts = openingHours.toLowerCase().split(';');
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed) continue;

        let daysMatch = false;
        const dayRangeRegex = /([a-z]{2})\s*-\s*([a-z]{2})/;
        const singleDayRegex = /\b([a-z]{2})\b/g;

        const timeMatch = trimmed.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
        if (!timeMatch) continue;

        const startMin = parseInt(timeMatch[1], 10) * 60 + parseInt(timeMatch[2], 10);
        const endMin = parseInt(timeMatch[3], 10) * 60 + parseInt(timeMatch[4], 10);

        const dayRange = trimmed.match(dayRangeRegex);
        if (dayRange) {
          const startDayIdx = dayNames.indexOf(dayRange[1]);
          const endDayIdx = dayNames.indexOf(dayRange[2]);
          if (startDayIdx !== -1 && endDayIdx !== -1) {
            const todayIdx = now.getDay();
            if (startDayIdx <= endDayIdx) {
              daysMatch = todayIdx >= startDayIdx && todayIdx <= endDayIdx;
            } else {
              daysMatch = todayIdx >= startDayIdx || todayIdx <= endDayIdx;
            }
          }
        } else {
          const singleDays = Array.from(trimmed.matchAll(singleDayRegex)).map(m => m[1]);
          if (singleDays.length > 0) {
            daysMatch = singleDays.includes(currentDay);
          } else {
            daysMatch = true;
          }
        }

        if (daysMatch) {
          if (endMin < startMin) {
            if (currentMinutes >= startMin || currentMinutes <= endMin) {
              return true;
            }
          } else {
            if (currentMinutes >= startMin && currentMinutes <= endMin) {
              return true;
            }
          }
        }
      }
    } catch (err) {
      console.error('Error parsing opening hours:', err);
    }
    return false;
  };

  const handlePremiumFilterClick = (filterId: string) => {
    const isUserPremium = hasPremiumFeature(userProfile, 'advanced_filters');
    if (!isUserPremium) {
      setIsPremiumUpsellOpen(true);
      return;
    }

    setActivePremiumFilters(prev =>
      prev.includes(filterId)
        ? prev.filter(id => id !== filterId)
        : [...prev, filterId]
    );
  };



  const { toast } = useToast();
  const { user, userProfile, loading: authLoading } = useAuth();
  const placePolicy = usePlaceFeedPolicy();
  const currentLocation = useDiscoverLocationName(!!user && !manualDestination);
  const cityName = manualDestination?.city || manualDestination?.name || currentLocation.name;
  const isResolvingLocation = isLocationLoading || currentLocation.isResolving;
  const locationLabel = cityName
    ? (!manualDestination && currentLocation.isLastKnown ? `${language === 'de' ? 'Zuletzt' : 'Last known'}: ${cityName}` : cityName)
    : isResolvingLocation
      ? (language === 'de' ? 'Standort wird ermittelt…' : 'Finding your location…')
      : (language === 'de' ? 'Standort nicht ermittelt' : 'Location unavailable');
  const handleUseDeviceLocation = () => {
    if (planningState.isPlanning) exitPlanningMode();
    currentLocation.refresh();
  };
  const { hiddenIds: hiddenCategoryIds, sortBy, setSortBy, ready: categoryVisibilityReady, toggle: toggleCategoryVisibility, showAll: showAllCategories, syncError: feedPreferencesSyncError, retrySync: retryFeedPreferencesSync } = useFeedCategoryVisibility(user?.uid, FEED_CATEGORY_IDS);
  const hiddenCategoryQueries = useMemo(() => availableTabs
    .filter(tab => hiddenCategoryIds.includes(tab.id))
    .flatMap(tab => tab.query), [hiddenCategoryIds]);

  useEffect(() => {
    const isUserPremium = hasPremiumFeature(userProfile, 'advanced_filters');
    if (!isUserPremium && activePremiumFilters.length > 0) {
      setActivePremiumFilters([]);
    }
  }, [userProfile, activePremiumFilters]);

  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [selectedMapEntity, setSelectedMapEntity] = useState<SelectedMapEntity>(null);
  const { favorites, addFavorite, removeFavorite, checkIsFavorite } = useFavorites();
  const [isMobile, setIsMobile] = useState(false);
  const [gridColumns, setGridColumns] = useState<2 | 3 | 4 | 5 | null>(null);

  // Deselect selected friend if they walk out of range, get blocked/unfriended, or radar is disabled
  useEffect(() => {
    if (selectedMapEntity?.type === 'friend') {
      const friendId = selectedMapEntity.id;
      const stillExists = nearbyFriends.some((f) => f.userId === friendId);
      if (!radarEnabled) {
        setSelectedMapEntity(null);
      } else if (!stillExists) {
        if (complete) {
          setSelectedMapEntity(null);
        } else {
          // Incomplete response & missing -> keep details open but strip location/distance fields!
          const prevData = (selectedMapEntity.data || {}) as any;
          if ('approximateLatitude' in prevData || prevData.isLocationCurrent !== false) {
            setSelectedMapEntity({
              ...selectedMapEntity,
              data: {
                userId: prevData.userId,
                username: prevData.username,
                displayName: prevData.displayName,
                avatarUrl: prevData.avatarUrl,
                isLocationCurrent: false, // Explicitly false
              } as any,
            });
          }
        }
      }
    }
  }, [nearbyFriends, radarEnabled, selectedMapEntity, complete]);

  // Single source of truth: viewMode is managed purely via React state (Variante A)



  useEffect(() => {
    const checkViewport = () => {
      const width = window.innerWidth;
      setIsMobile(width < 640);
      if (width >= 1536) {
        setGridColumns(5);
      } else if (width >= 1280) {
        setGridColumns(4);
      } else if (width >= 1024) {
        setGridColumns(3);
      } else {
        setGridColumns(2);
      }
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Background scroll lock
  useEffect(() => {
    const isAnyModalOpen = !!selectedPlace || !!activityModalPlace || isLocationSearchOpen || isPremiumUpsellOpen;
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [selectedPlace, activityModalPlace, isLocationSearchOpen, isPremiumUpsellOpen]);

  const isCommunityCategory = activeTabId === "Community";
  const isFavoritesCategory = activeTabId === "Favorites";
  const isHighlightsCategory = activeTabId === "Highlights";
  const isAktivCategory = activeTabId === "Active";
  const isMySpotsCategory = activeTabId === "MySpots";

  const userJoinedActivities = useMemo(() => {
    if (!user?.uid || !communityActivities) return [];
    return communityActivities.filter((item: Activity) => {
      if (!item) return false;
      if (item.status === 'cancelled' || item.status === 'completed' || item.status === 'blacklisted') return false;
      const isHost = item.hostId === user.uid;
      const isParticipant = Array.isArray(item.participantIds) && item.participantIds.includes(user.uid);
      return isHost || isParticipant;
    });
  }, [user?.uid, communityActivities]);

  const hasJoinedSpots = userJoinedActivities.length > 0;

  useEffect(() => {
    if (isMySpotsCategory && !hasJoinedSpots) {
      setActiveTabId("");
      setActiveCategory([]);
    }
  }, [isMySpotsCategory, hasJoinedSpots]);

  useEffect(() => {
    if (authLoading || !user?.uid || !userProfile || userProfile.onboardingCompleted === false) {
      setCommunityActivities([]);
      setCommunityError(null);
      setIsCommunityLoading(false);
      return;
    }
    setIsCommunityLoading(true);
    setCommunityError(null);

    const unsubscribe = subscribeCommunityActivities(
      (activities) => {
        setCommunityActivities(activities);
        setIsCommunityLoading(false);
      },
      (error) => {
        console.error("Failed to subscribe to community activities:", error);
        setCommunityError(error);
        setIsCommunityLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [communityRetryTrigger, authLoading, user?.uid, userProfile?.onboardingCompleted]);

  // MULTI-SOURCE FETCHER (Geoapify vs Firestore)
  const multiFetcher = async (key: any) => {
    if (!key) return null;
    const { type, cursorValue } = key;
    const startTime = Date.now();
    if (['geoapify', 'multi_fetch_discovery', 'geocoding', 'city_catalog'].includes(type)) {
      const catalog = await loadSpotCatalog(user?.uid, key);
      if (catalog) return catalog;
      // Keep an in-progress catalog pagination from switching to a different provider.
      if (type === 'city_catalog') return { features: [], _catalog: true, _catalogHasMore: false };
    }
    const queryCacheKey = ['geoapify', 'multi_fetch_discovery', 'geocoding'].includes(type) ? placeQueryKey(key) : null;
    if (queryCacheKey) {
      const cached = await getCachedPlaceQuery(queryCacheKey);
      if (cached !== null) { monitoring.logCacheHit(); return cached; }
    }
    let completeQuery = true;
    try {
      let result: any = null;
      if (type === 'geoapify') {
        const { lat, lng, radiusMeters, categories, queryLimit = 50, offset = 0 } = key;
        debugLog('feed', 'multiFetcher type=geoapify', { categories, lat, lng });
        debugLog('feed', 'Fetching fresh from Geoapify for category tab:', categories);
        const { callGeoapifyGateway } = await import('@/lib/geoapify');
        result = await callGeoapifyGateway('places', {
          categories: categories.join(','),
          filter: `circle:${lng},${lat},${radiusMeters}`,
          bias: `proximity:${lng},${lat}`,
          limit: String(queryLimit),
          offset: String(offset),
        });
        if (result?.features && Array.isArray(result.features) && lat && lng && radiusMeters) {
          const placesToCache: Place[] = result.features.map((f: any, idx: number) => {
            const props = f.properties || f;
            const fLat = f.geometry?.coordinates?.[1] ?? props.lat;
            const fLon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
            const id = props.place_id || props.id || `place_${idx}_${fLat}_${fLon}`;
            const name = props.name || props.formatted || 'Unbenannter Ort';
            return {
              id,
              name,
              address: props.address_line2 || props.formatted || props.street || '',
              categories: props.categories || [],
              lat: fLat,
              lon: fLon,
              distance: props.distance ? props.distance / 1000 : undefined,
              rating: props.rating || 4.5,
              relevanceScore: props.relevanceScore || 80,
            } as Place;
          });
          void saveTilePlaces(lat, lng, radiusMeters, placesToCache);
        }
      } else if (type === 'multi_fetch_discovery') {
        const { lat, lng, radiusMeters: r, buckets } = key;

        const { callGeoapifyGateway } = await import('@/lib/geoapify');
        const discoveryPage = await fetchDiscoveryPage(buckets, async bucket => {
          return await callGeoapifyGateway('places', {
              categories: bucket.categories,
              filter: `circle:${lng},${lat},${r}`,
              bias: `proximity:${lng},${lat}`,
              limit: String(DISCOVERY_PAGE_SIZE),
              offset: String(bucket.offset),
            });
        });
        const merged = discoveryPage.features;
        completeQuery = !discoveryPage._partial;

        // Gefundene Orte im lokalen Cache speichern
        if (merged.length > 0) {
          const placesToCache: Place[] = merged.map((f: any, idx: number) => {
            const props = f.properties || f;
            const fLat = f.geometry?.coordinates?.[1] ?? props.lat;
            const fLon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
            const id = props.place_id || props.id || `place_${idx}_${fLat}_${fLon}`;
            const name = props.name || props.formatted || 'Unbenannter Ort';
            return {
              id,
              name,
              address: props.address_line2 || props.formatted || props.street || '',
              categories: props.categories || [],
              lat: fLat,
              lon: fLon,
              distance: props.distance ? props.distance / 1000 : undefined,
              rating: props.rating || 4.5,
              relevanceScore: props.relevanceScore || 80,
            } as Place;
          });

          void saveTilePlaces(lat, lng, r, placesToCache);
        }

        result = discoveryPage;
      } else if (type === 'geocoding') {
        const { callGeoapifyGateway } = await import('@/lib/geoapify');
        const { lat, lng, radiusMeters, searchText } = key;
        const rMeters = radiusMeters;
        const fallbackRadius = rMeters;
        const filterStr = `circle:${lng},${lat},${fallbackRadius}`;
        const biasStr = `proximity:${lng},${lat}`;
        const res = await callGeoapifyGateway('geocoding', {
          text: searchText,
          ...(filterStr ? { filter: filterStr, bias: biasStr } : {}),
        });
        result = { features: toGeocodingFeatures(res) };
      } else if (type === 'activities') {
        const queryLimit = 300;
        const constraints: any[] = [
          where('categories', 'array-contains', 'user_event'),
          limit(queryLimit)
        ];
        const q = query(collection(db!, 'activities'), ...constraints);
        const snap = await getDocs(q);
        result = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      } else if (type === 'active_places') {
        const queryLimit = key.pageIndex === 0 ? 50 : 10;
        const constraints: any[] = [
          where('activityCount', '>', 0),
          orderBy('activityCount', 'desc'),
          limit(queryLimit)
        ];
        if (cursorValue !== null) constraints.push(startAfter(cursorValue));
        const q = query(collection(db!, 'places'), ...constraints);
        const snap = await getDocs(q);
        result = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      } else if (type === 'highlights') {
        const queryLimit = key.pageIndex === 0 ? 50 : 10;
        const constraints: any[] = [
          where('upvotes', '>', 0),
          orderBy('upvotes', 'desc'),
          limit(queryLimit)
        ];
        if (cursorValue !== null) constraints.push(startAfter(cursorValue));
        const q = query(collection(db!, 'places'), ...constraints);
        const snap = await getDocs(q);
        result = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      }

      if (type === 'geoapify' || type === 'multi_fetch_discovery' || type === 'geocoding') {
        monitoring.logRequest(Date.now() - startTime, true);
      }
      if (queryCacheKey && completeQuery && result) await savePlaceQuery(queryCacheKey, result);
      return result;
    } catch (error: any) {
      console.error('[FEED QUERY ERROR]', { type, message: error.message });
      if (type === 'geoapify' || type === 'multi_fetch_discovery' || type === 'geocoding') {
        monitoring.logRequest(Date.now() - startTime, false);
      }
      throw error;
    }

    return null;
  };

  const GEOAPIFY_MAX_OFFSET = 500;

  const getKey = (pageIndex: number, previousPageData: any) => {
    if (authLoading || !user?.uid || !userProfile || userProfile.onboardingCompleted === false) return null;
    if (isFavoritesCategory) return null;
    if (previousPageData?._catalog) {
      if (!previousPageData._catalogHasMore) return null;
      return { ...previousPageData._catalogQuery, offset: previousPageData._catalogNextOffset, pageIndex };
    }
    if (previousPageData) {
      const firstPage = Array.isArray(previousPageData) ? previousPageData[0] : previousPageData;
      if (firstPage?._fromCache) return null;
      if ((previousPageData.features && previousPageData.features.length === 0 && !previousPageData._discoveryBuckets) ||
          (Array.isArray(previousPageData) && previousPageData.length === 0)) return null;
    }

    if (isCommunityCategory || isMySpotsCategory) {
      return null;
    }

    if (isAktivCategory) {
      const cursor = pageIndex === 0 ? null : previousPageData[previousPageData.length - 1]?.activityCount;
      return { type: 'active_places', cursorValue: cursor, pageIndex };
    }

    if (isHighlightsCategory) {
      const cursor = pageIndex === 0 ? null : previousPageData[previousPageData.length - 1]?.upvotes;
      return { type: 'highlights', cursorValue: cursor, pageIndex };
    }
    if (!userLocation) return null;

    const radiusMeters = maxDistance ? maxDistance * 1000 : 100000;

    if (isSearching) {
      return null;
    }

    if (shouldFilterByName && debouncedSearchQuery) {
      if (pageIndex > 0) return null;
      return { type: 'geocoding', searchVersion: 2, pageIndex, searchText: debouncedSearchQuery, lat: userLocation.lat, lng: userLocation.lng, radiusMeters };
    }

    const rawCategories: string[] = activeCategory.length > 0
      ? activeCategory
      : (debouncedSearchQuery ? [] : [
        "entertainment",
        "adult.nightclub",
        "sport.stadium",
        "sport.ice_rink",
        "entertainment.escape_game",
        "leisure",
        "sport",
        "tourism.attraction"
      ]);

    const categoriesToFetch = rawCategories.map(tag => tag.trim()).filter(Boolean);

    if (debouncedSearchQuery && categoriesToFetch.length === 0 && !isSearching) {
      return null;
    }

    if (activeCategory.length > 0) {
      const queryLimit = pageIndex === 0 ? 50 : 25;
      const offset = pageIndex === 0 ? 0 : 50 + (pageIndex - 1) * 25;
      if (offset > GEOAPIFY_MAX_OFFSET) return null;
      return { type: 'geoapify', queryLimit, offset, pageIndex, lat: userLocation.lat, lng: userLocation.lng, radiusMeters, categories: categoriesToFetch };
    }

    const buckets = getDiscoveryBucketCursors(pageIndex === 0 ? undefined : previousPageData);
    if (buckets.length === 0) return null;
    return {
        type: 'multi_fetch_discovery',
        lat: userLocation.lat,
        lng: userLocation.lng,
        radiusMeters,
        pageIndex,
        discoveryVersion: 2,
        buckets,
      };
  }

  const { data, size, setSize, isValidating, error, mutate } = useSWRInfinite((pageIndex, previousPageData) => {
    const key = getKey(pageIndex, previousPageData);
    return key ? { ...key, uid: user?.uid } : null;
  }, multiFetcher, {
    revalidateFirstPage: false,
    dedupingInterval: 300000, // Increase deduping interval to 5 mins to prevent redundant API queries
  });

  const [cachedData, setCachedData] = useState<any[] | undefined>(undefined);

  // Load cached data
  useEffect(() => {
    if (!userLocation) return;
    const cacheKey = getFeedCacheKey({
      lat: userLocation.lat,
      lng: userLocation.lng,
      activeCategory,
      activeTabId,
      debouncedSearchQuery,
      radiusMeters: maxDistance === null ? 100000 : maxDistance * 1000,
    });
    const entry = getFeedCache(cacheKey);
    if (entry) {
      setCachedData(entry.data);
      monitoring.logCacheHit();
    } else {
      setCachedData(undefined);
    }
  }, [userLocation, activeCategory, activeTabId, debouncedSearchQuery, maxDistance]);

  // Save SWR data to cache
  useEffect(() => {
    if (!data || !userLocation || isValidating || isSearching) return;
    const cacheKey = getFeedCacheKey({
      lat: userLocation.lat,
      lng: userLocation.lng,
      activeCategory,
      activeTabId,
      debouncedSearchQuery,
      radiusMeters: maxDistance === null ? 100000 : maxDistance * 1000,
    });
    setFeedCache(cacheKey, data);
  }, [data, userLocation, activeCategory, activeTabId, debouncedSearchQuery, maxDistance, isValidating, isSearching]);

  const displayData = data || cachedData;

  const [votesMap, setVotesMap] = useState<Record<string, { upvotes: number; downvotes: number; weightedUpvotes: number; weightedDownvotes: number; voteBoostScore: number }>>({});

  const useDefaultFeedMix = shouldComposeDefaultFeed({ sortBy, tabId: activeTabId, categories: activeCategory,
    filters: activePremiumFilters, hiddenQueries: hiddenCategoryQueries, search: debouncedSearchQuery, submittedSearch: submittedSearchQuery });

  const recommendations = useMemo(() => {
    if (!userLocation || isOpenRoomsMode || sortBy !== 'recommended' || activeTabId || activeCategory.length ||
        activePremiumFilters.length || debouncedSearchQuery || submittedSearchQuery) return [];
    const localSpots = getBremerhavenSpotRecommendations(
      { lat: userLocation.rawLat, lng: userLocation.rawLng }, maxDistance,
    );
    return applyFilters(localSpots.map(place => ({ properties: place })), [], userProfile?.blacklist?.hard || [])
      .map(({ properties }: { properties: Place }) => properties);
  }, [userLocation, isOpenRoomsMode, sortBy, activeTabId, activeCategory.length, activePremiumFilters.length,
    debouncedSearchQuery, submittedSearchQuery, maxDistance, userProfile?.blacklist?.hard]);


  const basePlaces = useMemo(() => {
    if (!displayData || isCommunityCategory || isFavoritesCategory) return [];
    if (isHighlightsCategory || isAktivCategory) {
      return displayData.flat().map((place: any) => {
        let distance = place.distance;
        if (distance === undefined && userLocation && place.lat && place.lon) {
          distance = calculateDistance(userLocation.lat, userLocation.lng, place.lat, place.lon);
        }
        return { ...place, distance } as Place;
      });
    }

    const discovered = displayData.flatMap(page => {
      const features = page?.features || [];
      const itemsToFilter = features.map((f: any) => {
        const props = f.properties || {};
        const lat = f.geometry?.coordinates?.[1] ?? props.lat;
        const lon = f.geometry?.coordinates?.[0] ?? props.lon ?? props.lng;
        const distKm = getDiscoveryDistanceKm(f, userLocation, page._fromCache);

        return {
          tags: Array.isArray(props.categories) ? props.categories : [props.categories],
          properties: { ...props, lat, lon },
          distance: distKm
        };
      });

      const distanceCappedItems = maxDistance
        ? itemsToFilter.filter((item: any) => item.distance <= maxDistance)
        : itemsToFilter;

      const safeItems = applyFilters(distanceCappedItems, activeCategory, userProfile?.blacklist?.hard || [], shouldFilterByName);
      debugLog('feed', 'safeItems after applyFilters count:', safeItems.length, 'activeCategory:', activeCategory);

      return safeItems.map((item: any) => {
        const props = item.properties;
        let rating;
        if (props.datasource?.raw?.rating) {
          const parsedRating = parseFloat(props.datasource.raw.rating);
          if (!isNaN(parsedRating)) rating = Math.max(0, Math.min(5, parsedRating));
        }
        const cats = normalizePlaceCategories(props.categories);
        const distance = item.distance;
        return {
          id: props.place_id || props.id,
          name: getPlaceDisplayName(props, language),
          address: props.address || props.address_line2 || (language === "de" ? "Keine Adresse verfügbar" : "No address available"),
          categories: cats,
          lat: props.lat,
          lon: props.lon,
          rating: rating,
          distance: distance,
          openingHours: props.opening_hours || props.datasource?.raw?.opening_hours || null
        } as Place;
      });
    });
    return mergeSpotRecommendations(discovered, recommendations);
  }, [displayData, isCommunityCategory, isAktivCategory, isHighlightsCategory, isFavoritesCategory, language, userProfile, userLocation, activeCategory, maxDistance, recommendations]);

  const places = useMemo(() => {
    return orchestrateFeedPipeline({
      basePlaces,
      votesMap,
      userProfile,
      userLocation,
      sessionEpoch: sessionEpochRef.current,
      activePremiumFilters,
      enableNewRankingPipeline: ENABLE_NEW_RANKING_PIPELINE,
      useDefaultFeedMix,
    });
  }, [basePlaces, votesMap, userProfile, userLocation, activePremiumFilters, useDefaultFeedMix]);

  const visibleCommunityActivities = useMemo(() => {
    const rawList = communityActivities;
    const uniqueMap = new Map<string, Activity>();
    for (const item of rawList) {
      if (item?.id) uniqueMap.set(item.id, item);
    }
    const list = Array.from(uniqueMap.values());
    const now = Date.now();
    let filteredList = list.filter((item: any) => {
      if (!placePolicy.isVisible(item)) return false;
      if (!item) return false;
      if (item.status === 'cancelled' || item.status === 'completed' || item.status === 'blacklisted') return false;
      
      // Community tab: Exclude activities tied to a Geoapify spot (place_activity)
      const isGeoapifySpotActivity = item.creationSource === 'place_activity' || (item.placeId && item.placeId !== 'custom') || item.isUserEvent === false;
      if (isGeoapifySpotActivity) return false;

      const hostId = item.hostId;
      if (hostId && userProfile?.blacklist) {
        const hardBlocked = userProfile.blacklist.hard || [];
        const softBlocked = userProfile.blacklist.soft || [];
        if (hardBlocked.includes(hostId) || softBlocked.includes(hostId)) return false;
      }
      if (item.id && userProfile?.hiddenEntityIds?.includes(item.id)) return false;
      if (item.activityEndDate?.toMillis) {
        if (item.activityEndDate.toMillis() < now) return false;
      } else if (item.activityDate?.toMillis) {
        if (item.activityDate.toMillis() + ACTIVITY_EXPIRY_THRESHOLD_MS < now) return false;
      }
      return true;
    });

    if (userLocation) {
      filteredList = filteredList.map((item: any) => {
        let distance = undefined;
        if (item.lat && (item.lon || item.lng)) {
          distance = calculateDistance(userLocation.lat, userLocation.lng, item.lat, item.lon || item.lng);
        }
        return { ...item, distance };
      });
      const effectiveMaxDistance = maxDistance !== null ? maxDistance : 100;
      filteredList = filteredList.filter((item: any) => {
        return item.distance !== undefined && item.distance !== null && item.distance <= effectiveMaxDistance;
      });
    }

    if (debouncedSearchQuery) {
      const queryLower = debouncedSearchQuery.toLowerCase();
      filteredList = filteredList.filter((item: any) => {
        const titleMatch = item.title && item.title.toLowerCase().includes(queryLower);
        const descMatch = item.description && item.description.toLowerCase().includes(queryLower);
        const placeMatch = item.placeName && item.placeName.toLowerCase().includes(queryLower);
        const categoryMatch = item.category && item.category.toLowerCase().includes(queryLower);
        return titleMatch || descMatch || placeMatch || categoryMatch;
      });
    }

    if (activeCategory.includes('women_only')) {
      filteredList = filteredList.filter((item: any) => {
        const genders = item.requirements?.gender;
        return Array.isArray(genders) && genders.length === 1 && genders[0] === 'female';
      });
    } else if (activeCategory.includes('men_only')) {
      filteredList = filteredList.filter((item: any) => {
        const genders = item.requirements?.gender;
        return Array.isArray(genders) && genders.length === 1 && genders[0] === 'male';
      });
    } else if (activeCategory.includes('diverse_only')) {
      filteredList = filteredList.filter((item: any) => {
        const genders = item.requirements?.gender;
        return Array.isArray(genders) && genders.length === 1 && genders[0] === 'diverse';
      });
    } else if (activeCategory.includes('custom_gender')) {
      filteredList = filteredList.filter((item: any) => {
        const genders = item.requirements?.gender;
        return Array.isArray(genders) && genders.length > 0 && genders.length < 3;
      });
    }

    return [...filteredList].sort((a, b) => {
      const timeA = a.activityDate?.toMillis ? a.activityDate.toMillis() : 0;
      const timeB = b.activityDate?.toMillis ? b.activityDate.toMillis() : 0;
      return timeA - timeB;
    });
  }, [communityActivities, userProfile, userLocation, maxDistance, debouncedSearchQuery, placePolicy.ready, placePolicy.policies]);

  const visibleMySpotsActivities = useMemo(() => {
    let list = userJoinedActivities;
    if (debouncedSearchQuery) {
      const queryLower = debouncedSearchQuery.toLowerCase();
      list = list.filter((item: any) => {
        const titleMatch = item.title && item.title.toLowerCase().includes(queryLower);
        const descMatch = item.description && item.description.toLowerCase().includes(queryLower);
        const placeMatch = item.placeName && item.placeName.toLowerCase().includes(queryLower);
        const categoryMatch = item.category && item.category.toLowerCase().includes(queryLower);
        return titleMatch || descMatch || placeMatch || categoryMatch;
      });
    }
    return [...list].sort((a, b) => {
      const timeA = a.activityDate?.toMillis ? a.activityDate.toMillis() : 0;
      const timeB = b.activityDate?.toMillis ? b.activityDate.toMillis() : 0;
      return timeA - timeB;
    });
  }, [userJoinedActivities, debouncedSearchQuery]);

  const openRooms = useMemo(() => {
    if (!userLocation) return [];
    
    const rawList = communityActivities;
    const uniqueMap = new Map<string, Activity>();
    for (const item of rawList) {
      if (item?.id) uniqueMap.set(item.id, item);
    }
    const list = Array.from(uniqueMap.values());
    const now = currentTime || Date.now();

    return list.filter((item) => {
      if (!placePolicy.isVisible(item)) return false;
      // 1-5. Authoritative availability / joinability / expiry checks
      if (!isActivityRoomOpen(item, now, userProfile)) return false;

      // 6. Location and filtering scope
      if (item.lat && (item.lon || (item as any).lng)) {
        const itemLon = item.lon || (item as any).lng;
        const distance = calculateDistance(userLocation.lat, userLocation.lng, item.lat, itemLon);
        const effectiveMaxDistance = maxDistance !== null ? maxDistance : 100;
        if (distance > effectiveMaxDistance) return false;
      } else {
        return false;
      }

      return true;
    });
  }, [communityActivities, userProfile, userLocation, maxDistance, currentTime, placePolicy.ready, placePolicy.policies]);

  const uniqueParticipantsCount = useMemo(() => {
    if (!userLocation) return null;
    const set = new Set<string>();
    for (const room of openRooms) {
      if (room.hostId && room.hostId.trim()) set.add(room.hostId.trim());
      if (Array.isArray(room.participantIds)) {
        for (const pid of room.participantIds) {
          if (pid && pid.trim()) set.add(pid.trim());
        }
      }
    }
    return set.size;
  }, [openRooms, userLocation]);

  const openRoomsCount = userLocation ? openRooms.length : null;

  const sortedOpenRooms = useMemo(() => {
    if (!userLocation) return [];

    const now = currentTime || Date.now();
    const getEventTimes = (item: Activity) => {
      const startMs = item.activityDate?.toMillis ? item.activityDate.toMillis() : 0;
      const endMs = item.activityEndDate?.toMillis 
        ? item.activityEndDate.toMillis() 
        : (startMs ? startMs + ACTIVITY_EXPIRY_THRESHOLD_MS : 0);
      return { startMs, endMs };
    };

    return [...openRooms].sort((a, b) => {
      const timeA = getEventTimes(a);
      const timeB = getEventTimes(b);

      const isAStarted = timeA.startMs <= now;
      const isBStarted = timeB.startMs <= now;

      // 1. currently started, still valid, and still joinable rooms (started comes first)
      if (isAStarted && !isBStarted) return -1;
      if (!isAStarted && isBStarted) return 1;

      // 2. started rooms: sort by most recent start first (start time descending)
      if (isAStarted && isBStarted) {
        if (timeB.startMs !== timeA.startMs) {
          return timeB.startMs - timeA.startMs;
        }
      }

      // 3. upcoming rooms: sort by soonest start first (start time ascending)
      if (!isAStarted && !isBStarted) {
        if (timeA.startMs !== timeB.startMs) {
          return timeA.startMs - timeB.startMs;
        }
      }

      // 4. distance ascending
      const distA = a.lat && (a.lon || (a as any).lng) ? calculateDistance(userLocation.lat, userLocation.lng, a.lat, a.lon || (a as any).lng) : 999999;
      const distB = b.lat && (b.lon || (b as any).lng) ? calculateDistance(userLocation.lat, userLocation.lng, b.lat, b.lon || (b as any).lng) : 999999;
      if (distA !== distB) return distA - distB;

      // 5. stable activity ID fallback
      return (a.id || "").localeCompare(b.id || "");
    });
  }, [openRooms, userLocation, currentTime]);

  // Reuse the existing room subscription; cards only present its first joinable activity.
  const placeActivityPreviews = useMemo(() => {
    const previews = new Map<string, Activity>();
    for (const activity of sortedOpenRooms) {
      if (activity.placeId && !activity.isCustomActivity && !previews.has(activity.placeId)) {
        previews.set(activity.placeId, activity);
      }
    }
    return previews;
  }, [sortedOpenRooms]);


  const { items: visiblePlaces, hasHiddenMatches: hasHiddenPlaceMatches } = useMemo(() => {
    if (!categoryVisibilityReady || !placePolicy.ready) return { items: [], hasHiddenMatches: false };
    let filtered = places.filter(place => {
      if (!placePolicy.isVisible(place)) return false;
      if (userProfile?.hiddenEntityIds?.includes(place.id)) return false;
      if (!debouncedSearchQuery || !shouldFilterByName) return true;
      const rawName = place.name;
      const name = typeof rawName === 'string'
        ? rawName
        : (rawName && typeof rawName === 'object'
           ? ((rawName as any).de || (rawName as any).en || Object.values(rawName).find(v => typeof v === 'string') || '')
           : String(rawName || ''));
      return getPlaceSearchScore({ ...place, name }, debouncedSearchQuery) > 0;
    });

    if (isHighlightsCategory || isAktivCategory) {
      const effectiveMaxDistance = maxDistance !== null ? maxDistance : 100;
      filtered = filtered.filter(place => place.distance !== undefined && place.distance !== null && place.distance <= effectiveMaxDistance);
    }

    const hasHiddenMatches = filtered.some(place => isFeedCategoryHidden(place.categories || [], hiddenCategoryQueries));
    filtered = filtered.filter(place => !isFeedCategoryHidden(place.categories || [], hiddenCategoryQueries));

    const uniqueMap = new Map<string, Place>();
    filtered.forEach((place, index) => {
      const id = place.id ||
                 (place as any).place_id ||
                 (place as any).properties?.place_id ||
                 (place.name && place.lat !== undefined && place.lon !== undefined ? `${place.name}_${place.lat}_${place.lon}` : `fallback_index_${index}`);
      if (!uniqueMap.has(id)) {
        uniqueMap.set(id, place);
      }
    });
    const uniqueFiltered = Array.from(uniqueMap.values());

    const withPolicies = uniqueFiltered.map(place => placePolicy.applyEditorialPolicy(place));
    const ordered = sortFeedPlaces(withPolicies, sortBy);
    if (shouldFilterByName && debouncedSearchQuery && sortBy === 'recommended') {
      return { items: sortPlaceSearchMatches(ordered, debouncedSearchQuery), hasHiddenMatches };
    }
    return { items: useDefaultFeedMix ? composeDefaultFeed(ordered) : ordered, hasHiddenMatches };
  }, [places, recommendations, userProfile, debouncedSearchQuery, shouldFilterByName, isHighlightsCategory, isAktivCategory, maxDistance, sortBy, categoryVisibilityReady, hiddenCategoryQueries, placePolicy.ready, placePolicy.policies, useDefaultFeedMix]);

  const finalFeedPlaces = useMemo<Place[]>(() => {
    if (!categoryVisibilityReady) return [];
    if (isFavoritesCategory) {
      const visibleFavorites = favorites.filter(place => !isFeedCategoryHidden(place.categories || [], hiddenCategoryQueries));
      if (sortBy === 'recommended') return visibleFavorites;
      const favoritesWithDistance = visibleFavorites.map(place => ({
        ...place,
        distance: getDiscoveryDistanceKm(place, userLocation, true),
      }));
      return sortFeedPlaces(favoritesWithDistance, sortBy);
    }
    return visiblePlaces.slice(0, visibleCount);
  }, [isFavoritesCategory, favorites, visiblePlaces, visibleCount, sortBy, userLocation, categoryVisibilityReady, hiddenCategoryQueries]);

  const hasHiddenCategoryMatches = isFavoritesCategory
    ? favorites.some(place => isFeedCategoryHidden(place.categories || [], hiddenCategoryQueries))
    : hasHiddenPlaceMatches;

  // Derive explicit active-mode values
  const activeFeedError = isFavoritesCategory
    ? null
    : ((isCommunityCategory || isMySpotsCategory) ? communityError : error);

  const activeFeedIsValidating = isFavoritesCategory
    ? false
    : ((isCommunityCategory || isMySpotsCategory) ? isCommunityLoading : isValidating);

  const activeFeedIsFetchingNextPage = isFavoritesCategory
    ? false
    : ((isCommunityCategory || isMySpotsCategory) ? false : Boolean(size > 0 && displayData && typeof displayData[size - 1] === "undefined"));

  const activeFeedIsInitialLoading = !categoryVisibilityReady || (isFavoritesCategory
    ? false
    : ((isCommunityCategory || isMySpotsCategory) 
        ? isCommunityLoading && communityActivities.length === 0
        : (!displayData && !error)));

  const activeFeedHasUsableData = categoryVisibilityReady && (isFavoritesCategory
    ? favorites.length > 0
    : (isMySpotsCategory
        ? userJoinedActivities.length > 0
        : (isCommunityCategory
            ? communityActivities.length > 0
            : (visiblePlaces.length > 0 || !!(displayData && displayData.length > 0 && (displayData[0]?.features?.length > 0 || displayData[0]?.length > 0))))));

  const activeVisibleItemCount = isFavoritesCategory
    ? finalFeedPlaces.length
    : (isMySpotsCategory
        ? visibleMySpotsActivities.length
        : (isCommunityCategory ? visibleCommunityActivities.length : visiblePlaces.length));

  const isLoadingInitialData = activeFeedIsInitialLoading;
  const hasUsableFeedData = activeFeedHasUsableData;
  const isInitialFeedLoading = activeFeedIsInitialLoading || (isLocationLoading && !activeFeedHasUsableData);
  const isFetchingNextPage = activeFeedIsFetchingNextPage;
  const isEmpty = activeVisibleItemCount === 0;

  const activeError = activeFeedError;

  const hasMoreFeedPages = useMemo(() => {
    if (isFavoritesCategory || isCommunityCategory || isMySpotsCategory || activeFeedError) return false;
    if (!displayData || displayData.length === 0) return true;
    const lastPage = displayData[displayData.length - 1];
    if (!lastPage) return true;
    if (lastPage._catalog) return lastPage._catalogHasMore;
    if (lastPage._fromCache) return false;
    if (lastPage._discoveryBuckets) return getDiscoveryBucketCursors(lastPage).length > 0;
    if (isAktivCategory || isHighlightsCategory) {
      const fbLimit = displayData.length === 1 ? 50 : 10;
      return lastPage.length >= fbLimit;
    }
    if (shouldFilterByName && debouncedSearchQuery) return false;
    const nextOffset = 50 + (displayData.length - 1) * 25;
    const expectedLimit = displayData.length === 1 ? 50 : 25;
    return nextOffset <= GEOAPIFY_MAX_OFFSET && (lastPage.features?.length || 0) >= expectedLimit;
  }, [displayData, activeFeedError, isFavoritesCategory, isCommunityCategory, isMySpotsCategory, isAktivCategory, isHighlightsCategory, shouldFilterByName, debouncedSearchQuery]);

  const isReachingEnd = isFavoritesCategory || isCommunityCategory || isMySpotsCategory ||
    getFeedLoadAction({ loadedCount: visiblePlaces.length, visibleCount, hasMorePages: hasMoreFeedPages }) === null;

  const handleActiveFeedRetry = useCallback(async () => {
    if (activeFeedIsValidating) return;

    if (isCommunityCategory || isMySpotsCategory) {
      setCommunityRetryTrigger(prev => prev + 1);
    } else if (isFavoritesCategory) {
      // no-op
    } else {
      try {
        await mutate();
      } catch (err) {
        console.error("Retry mutation failed:", err);
      }
    }
  }, [isCommunityCategory, isMySpotsCategory, isFavoritesCategory, activeFeedIsValidating, mutate]);

  // Feed metadata is cached for five minutes; open spot details still update live.
  const basePlaceIdsKey = useMemo(() => {
    if (basePlaces.length === 0 && recommendations.length === 0) return '';
    const ids: string[] = [];
    const seen = new Set<string>();
    [...basePlaces, ...recommendations].forEach(p => {
      if (p.id && !seen.has(p.id)) {
        seen.add(p.id);
        ids.push(p.id);
      }
    });
    return ids.join(',');
  }, [basePlaces, recommendations]);

  const activeUnsubs = useRef<Record<string, () => void>>({});

  // Reset metadata maps on authentication changes
  useEffect(() => {
    setPlacesMetaMap({});
    setVotesMap({});
    Object.values(activeUnsubs.current).forEach(unsub => unsub());
    activeUnsubs.current = {};
  }, [user?.uid]);

  // Reuse cached metadata watchers across pagination and filter changes.
  useEffect(() => {
    if (!db || !user?.uid) return;
    const placeIds = basePlaceIdsKey ? basePlaceIdsKey.split(',') : [];
    if (placeIds.length === 0) {
      Object.values(activeUnsubs.current).forEach(unsub => unsub());
      activeUnsubs.current = {};
      return;
    }

    const batchSize = 30; // Firestore 'in' query limit
    const requiredChunkKeys: string[] = [];
    const newUnsubs: Record<string, () => void> = {};

    for (let i = 0; i < placeIds.length; i += batchSize) {
      const chunk = placeIds.slice(i, i + batchSize);
      const chunkKey = chunk.join(',');
      requiredChunkKeys.push(chunkKey);

      if (activeUnsubs.current[chunkKey]) {
        newUnsubs[chunkKey] = activeUnsubs.current[chunkKey];
        delete activeUnsubs.current[chunkKey];
      } else {
        const unsub = watchCachedPlaceMetadata(user.uid, chunk, (snap) => {
          if (!requiredChunkKeys.includes(chunkKey)) return;

          setVotesMap(prev => {
            const updated = { ...prev };
            let changed = false;
            snap.forEach(docSnap => {
              const d = docSnap.data;
              const newEntry = {
                upvotes: d.upvotes || 0,
                downvotes: d.downvotes || 0,
                weightedUpvotes: d.weightedUpvotes ?? d.upvotes ?? 0,
                weightedDownvotes: d.weightedDownvotes ?? d.downvotes ?? 0,
                voteBoostScore: d.voteBoostScore ?? ((d.weightedUpvotes ?? d.upvotes ?? 0) - (d.weightedDownvotes ?? d.downvotes ?? 0))
              };
              const existing = prev[docSnap.id];
              if (!existing ||
                  existing.upvotes !== newEntry.upvotes ||
                  existing.downvotes !== newEntry.downvotes ||
                  existing.weightedUpvotes !== newEntry.weightedUpvotes ||
                  existing.weightedDownvotes !== newEntry.weightedDownvotes ||
                  existing.voteBoostScore !== newEntry.voteBoostScore) {
                updated[docSnap.id] = newEntry;
                changed = true;
              }
            });
            return changed ? updated : prev;
          });

          setPlacesMetaMap(prev => {
            const updated = { ...prev };
            let changed = false;
            snap.forEach(docSnap => {
              const d = docSnap.data;
              const newEntry = {
                upvotes: d.upvotes || 0,
                downvotes: d.downvotes || 0,
                userVotes: d.userVotes || {},
                communityScore: d.communityScore || 0,
                avgRating: d.avgRating || 0,
                reviewCount: d.reviewCount || 0,
                activityCount: d.activityCount || 0,
                weightedUpvotes: d.weightedUpvotes ?? d.upvotes ?? 0,
                weightedDownvotes: d.weightedDownvotes ?? d.downvotes ?? 0
              };
              const existing = prev[docSnap.id];
              if (!existing ||
                  existing.upvotes !== newEntry.upvotes ||
                  existing.downvotes !== newEntry.downvotes ||
                  existing.communityScore !== newEntry.communityScore ||
                  existing.avgRating !== newEntry.avgRating ||
                  existing.reviewCount !== newEntry.reviewCount ||
                  existing.activityCount !== newEntry.activityCount ||
                  existing.weightedUpvotes !== newEntry.weightedUpvotes ||
                  existing.weightedDownvotes !== newEntry.weightedDownvotes ||
                  JSON.stringify(existing.userVotes) !== JSON.stringify(newEntry.userVotes)) {
                updated[docSnap.id] = newEntry;
                changed = true;
              }
            });
            return changed ? updated : prev;
          });
        }, (error) => {
          console.error(`Metadata snapshot error for chunk [${chunkKey}]:`, error);
        });
        newUnsubs[chunkKey] = unsub;
      }
    }

    // Unsubscribe obsolete chunks
    Object.values(activeUnsubs.current).forEach(unsub => unsub());
    activeUnsubs.current = newUnsubs;
  }, [basePlaceIdsKey, db, user?.uid]);

  // Clean up all active subscriptions on component unmount
  useEffect(() => {
    return () => {
      Object.values(activeUnsubs.current).forEach(unsub => unsub());
      activeUnsubs.current = {};
    };
  }, []);

  // Cleanup stale place metadata when active ID set changes
  useEffect(() => {
    const activeIds = basePlaceIdsKey ? basePlaceIdsKey.split(',') : [];
    const activeIdSet = new Set(activeIds);

    setVotesMap(prev => {
      let changed = false;
      const cleaned = { ...prev };
      for (const id in cleaned) {
        if (!activeIdSet.has(id)) {
          delete cleaned[id];
          changed = true;
        }
      }
      return changed ? cleaned : prev;
    });

    setPlacesMetaMap(prev => {
      let changed = false;
      const cleaned = { ...prev };
      for (const id in cleaned) {
        if (!activeIdSet.has(id)) {
          delete cleaned[id];
          changed = true;
        }
      }
      return changed ? cleaned : prev;
    });
  }, [basePlaceIdsKey]);

  const feedObserverCleanup = useRef<(() => void) | null>(null);
  const isLoadingMore = useRef(false);
  const handleLoadMoreFeed = useCallback(async () => {
    if (isLoadingMore.current || isFavoritesCategory || isCommunityCategory || isMySpotsCategory) return;
    const action = getFeedLoadAction({ loadedCount: visiblePlaces.length, visibleCount,
      hasMorePages: hasMoreFeedPages, loading: isFetchingNextPage || isValidating });
    if (!action) return;
    setVisibleCount(prev => prev + PLACES_PER_PAGE);
    if (action === 'fetch') {
      isLoadingMore.current = true;
      try { await setSize(prev => prev + 1); }
      catch (error) { debugWarn('feed', 'Failed to load more spots', error); }
      finally { isLoadingMore.current = false; }
    }
  }, [visiblePlaces.length, visibleCount, hasMoreFeedPages, isFetchingNextPage, isValidating, setSize, isFavoritesCategory, isCommunityCategory, isMySpotsCategory]);

  const lastElementRef = useCallback((node: HTMLDivElement | null) => {
    feedObserverCleanup.current?.();
    feedObserverCleanup.current = null;
    if (!node || isReachingEnd || isFetchingNextPage || isValidating) return;
    feedObserverCleanup.current = observeFeedEnd(node, () => { void handleLoadMoreFeed(); });
  }, [isReachingEnd, isFetchingNextPage, isValidating, handleLoadMoreFeed]);

  useEffect(() => () => feedObserverCleanup.current?.(), []);



  const handleCategoryChange = (categoryId: string[], tabId: string) => {
    debugLog('feed', 'handleCategoryChange tapped:', { categoryId, tabId });
    setIsOpenRoomsMode(false);
    if (activeTabId !== tabId) {
      setIsSwitchingTab(true);
      setTimeout(() => setIsSwitchingTab(false), 800); // Guarantee skeleton animation for at least 800ms
    }
    clearSearch();
    setShouldFilterByName(false);
    setActiveCategory(categoryId);
    setActiveTabId(tabId);
    setActivityCategoryFilter('Alle');
    setVisibleCount(PLACES_PER_PAGE);
  };

  const clearSearch = () => {
    setSearchQuery(''); setSubmittedSearchQuery(''); setDebouncedSearchQuery('');
    setSearchRadiusKm(null); setSearchSource(undefined); setShouldFilterByName(false);
    setActiveCategory([]); setIsSearching(false);
  };
  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.slice(0, 200);
    if (!value.trim()) clearSearch(); else setSearchQuery(value);
  };
  useEffect(() => {
    if (!submittedSearchQuery) return;
    const controller = new AbortController();
    setIsSearching(true);
    const applyIntent = (intent: SearchIntent) => {
      if (controller.signal.aborted) return;
      setShouldFilterByName(intent.filterByName);
      setActiveCategory(intent.categories);
      setSearchRadiusKm(intent.radiusKm ?? null);
      setSearchSource(intent.source);
      setDebouncedSearchQuery(intent.filterByName ? intent.nameQuery || submittedSearchQuery : submittedSearchQuery);
    };
    const performSearch = async () => {
      try {
        const intent = await resolvePlaceSearchIntent(submittedSearchQuery, {
          signal: controller.signal,
          catalogHasMatch: async query => {
            if (!userLocation) return false;
            const result = await loadSpotCatalog(user?.uid, { lat: userLocation.lat, lng: userLocation.lng,
              radiusMeters: preferredMaxDistance === null ? 100000 : preferredMaxDistance * 1000, searchText: query });
            return !!result?.features.length;
          },
          interpret: async query => {
            const { fetchWithAppCheck } = await import('@/lib/api-client');
            const { auth } = await import('@/lib/firebase/client');
            const idToken = await auth?.currentUser?.getIdToken();
            if (controller.signal.aborted) throw new DOMException('Search cancelled', 'AbortError');
            const response = await fetchWithAppCheck('/api/parse-intent', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ query }), idToken, signal: controller.signal,
            });
            if (!response.ok) throw new Error('Search unavailable');
            return response.json();
          },
        });
        applyIntent(intent);
      } catch {
        applyIntent({ categories: [], filterByName: true, nameQuery: submittedSearchQuery, radiusKm: null, source: 'fallback' });
      } finally { if (!controller.signal.aborted) setIsSearching(false); }
    };
    void performSearch();
    return () => controller.abort();
  }, [submittedSearchQuery, searchRevision, user?.uid, userLocation?.lat, userLocation?.lng, preferredMaxDistance]);
  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) { clearSearch(); return; }
    if (query.length < 2) return;
    setIsOpenRoomsMode(false); setActiveTabId(''); setActiveCategory([]);
    setShouldFilterByName(false); setIsSearching(true);
    setSubmittedSearchQuery(query); setDebouncedSearchQuery(query);
    setSearchRevision(revision => revision + 1);
  };

  useEffect(() => {
    setVisibleCount(PLACES_PER_PAGE);
  }, [debouncedSearchQuery]);

  const handlePlaceSelect = useCallback((place: Place) => {
    setSelectedPlace(place);
    trackInteraction(place.id, place.categories, 'card_click', user?.uid);
    trackInteraction(place.id, place.categories, 'card_open', user?.uid);
  }, [user?.uid]);

  const handleDialogClose = () => {
    setSelectedPlace(null);
    setSelectedMapEntity(null);
  };

  const handleSelectMapEntity = (entity: SelectedMapEntity) => {
    setSelectedMapEntity(entity);
    if (!entity) {
      setSelectedPlace(null);
    }
  };

  const handleOpenActivityModal = useCallback((place: Place) => {
    if (!user) {
      router.push('/login');
      return;
    }
    setActivityModalPlace(place);
  }, [user, router]);
  const handleOpenCustomActivityModal = () => {
    if (!user) { router.push('/login'); return; }
    setPresetTitle('');
    setPresetCategory(undefined);
    setActivityModalPlace('custom');
  };

  const handleStartActivityIdea = (idea: ActivityIdea) => {
    if (!user) { router.push('/login'); return; }
    setPresetTitle(language === 'de' ? idea.titleDe : idea.titleEn);
    setPresetCategory(idea.category);
    setActivityModalPlace('custom');
  };

  const handleExploreClick = useCallback(() => {
    if (!openRoomsCount) return;
    setIsOpenRoomsMode(true);
    setScrollTriggerId((prev) => prev + 1);
  }, [openRoomsCount]);

  const handleCreateActivity = async (submission: CallableActivityPayload): Promise<boolean> => {
    if (!user) return false;
    try {
      const newActivityRef = await createActivity(submission);
      setActivityModalPlace(null);
      router.push(`/chat/${newActivityRef.id}`);
      return true;
    } catch (error: any) {
      console.error("Error creating activity:", error);
      toast({
        variant: "destructive",
        title: language === 'de' ? "Fehler beim Erstellen" : "Error creating activity",
        description: error.message || String(error),
      });
      return false;
    }
  };

  const handleJoin = async (activity: Activity) => {
    if (!user) { router.push('/login'); throw new Error('Login Required'); }
    try {
      const status = await joinActivity(activity.id!, user, null, null, activity.joinMode);
      if (status === 'joined') {
        router.push(`/chat/${activity.id}`);
      } else if (status === 'already_requested') {
        setRequestedActivityIds(prev => ({ ...prev, [activity.id!]: true }));
        toast({
          title: language === 'de' ? 'Du hast bereits eine Anfrage gesendet.' : 'You already sent a request.',
          description: language === 'de' ? 'Der Host hat deine Anfrage bereits erhalten.' : 'The host has already received your request.'
        });
      } else {
        setRequestedActivityIds(prev => ({ ...prev, [activity.id!]: true }));
        toast({ title: language === 'de' ? 'Anfrage gesendet!' : 'Request sent!', description: language === 'de' ? 'Der Host wird benachrichtigt.' : 'The host will be notified.' });
      }
      return status;
    } catch (error: any) { 
        toast({ variant: 'destructive', title: 'Error', description: error.message || String(error) });
        throw error; 
    }
  };

  const handleVotePlace = async (placeId: string, type: 'up' | 'down' | 'none', placeObj: Place) => {
    if (!user || isVotingPlace[placeId]) return;
    setIsVotingPlace(prev => ({ ...prev, [placeId]: true }));
    
    // Optimistic UI update in placesMetaMap
    setPlacesMetaMap(prev => {
      const currentMeta = prev[placeId] || {
        upvotes: placeObj.upvotes || 0,
        downvotes: placeObj.downvotes || 0,
        userVotes: placeObj.userVotes || {},
        communityScore: placeObj.globalScore || 0,
        avgRating: placeObj.rating || 0,
        reviewCount: 0,
        activityCount: placeObj.activityCount || 0,
        weightedUpvotes: placeObj.upvotes || 0,
        weightedDownvotes: placeObj.downvotes || 0
      };

      const prevVote = currentMeta.userVotes?.[user.uid] || 'none';
      let upDelta = 0;
      let downDelta = 0;
      const newUserVotes = { ...currentMeta.userVotes };

      if (prevVote === 'up') upDelta -= 1;
      else if (prevVote === 'down') downDelta -= 1;

      if (type === 'up') { upDelta += 1; newUserVotes[user.uid] = 'up'; }
      else if (type === 'down') { downDelta += 1; newUserVotes[user.uid] = 'down'; }
      else { delete newUserVotes[user.uid]; }

      return {
        ...prev,
        [placeId]: {
          ...currentMeta,
          upvotes: Math.max(0, currentMeta.upvotes + upDelta),
          downvotes: Math.max(0, currentMeta.downvotes + downDelta),
          userVotes: newUserVotes
        }
      };
    });

    try {
      await votePlace(placeId, user.uid, type, userProfile?.role, placeObj);
    } catch (error) {
      console.error("Voting failed, reverting optimistic update:", error);
      toast({
        variant: "destructive",
        title: language === 'de' ? "Abstimmung fehlgeschlagen" : "Voting failed",
        description: language === 'de' ? "Bitte versuche es später noch einmal." : "Please try again later."
      });
      // Revert optimistic update
      setPlacesMetaMap(prev => {
        const currentMeta = prev[placeId];
        if (!currentMeta) return prev;
        
        const prevVote = placeObj.userVotes?.[user.uid] || 'none';
        let upDelta = 0;
        let downDelta = 0;
        const newUserVotes = { ...currentMeta.userVotes };

        // Revert relative to current metadata state
        const optVote = currentMeta.userVotes?.[user.uid] || 'none';
        if (optVote === 'up') upDelta -= 1;
        else if (optVote === 'down') downDelta -= 1;

        if (prevVote === 'up') { upDelta += 1; newUserVotes[user.uid] = 'up'; }
        else if (prevVote === 'down') { downDelta += 1; newUserVotes[user.uid] = 'down'; }
        else { delete newUserVotes[user.uid]; }

        return {
          ...prev,
          [placeId]: {
            ...currentMeta,
            upvotes: Math.max(0, currentMeta.upvotes + upDelta),
            downvotes: Math.max(0, currentMeta.downvotes + downDelta),
            userVotes: newUserVotes
          }
        };
      });
    } finally {
      setIsVotingPlace(prev => ({ ...prev, [placeId]: false }));
    }
  };

  const handleBookmarkTogglePlace = (placeObj: Place) => {
    if (checkIsFavorite(placeObj.id)) {
      removeFavorite(placeObj.id);
    } else {
      addFavorite(placeObj);
    }
    trackInteraction(placeObj.id, placeObj.categories, 'favorite', user?.uid);
  };

  const increaseRadiusToNextOption = () => {
    if (maxDistance === 5) setMaxDistance(10);
    else if (maxDistance === 10) setMaxDistance(25);
    else if (maxDistance === 25) setMaxDistance(null);
  };

  const renderPulseHero = () => (
    <ActivaPulseHero
      cityName={isLocationLoading ? null : cityName}
      openRoomsCount={openRoomsCount}
      uniqueParticipantsCount={uniqueParticipantsCount}
      language={language}
      onExplore={handleExploreClick}
      loading={isInitialFeedLoading && !hasUsableFeedData}
      layout="strip"
      headingId="pulse-heading"
    />
  );

  const renderContent = () => {
    if (isOpenRoomsMode) {
      const renderList = () => {
        const visibleSlice = sortedOpenRooms.slice(0, visibleCount);
        const featuredActivity = visibleSlice[0] ?? null;
        const standardActivities = visibleSlice.slice(1);

        return (
          <div className="p-3 sm:p-6 flex flex-col gap-3 sm:gap-6">
            {featuredActivity && (
              <div className="w-full">
                <FeaturedActivityCard 
                  activity={featuredActivity as any} 
                  user={user} 
                  onJoin={handleJoin} 
                  hasRequested={requestedActivityIds[featuredActivity.id!]}
                />
              </div>
            )}
            {standardActivities.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-6">
                {standardActivities.map((item) => (
                  <div key={item.id} className="min-h-[210px] w-full">
                    <ActivityListItem 
                      activity={item as any} 
                      user={user} 
                      onJoin={handleJoin} 
                      hasRequested={requestedActivityIds[item.id!]}
                    />
                  </div>
                ))}
              </div>
            )}
            {visibleSlice.length === 0 && (
              <div className="flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-12 animate-in fade-in duration-300">
                <div className="bg-slate-100/80 dark:bg-neutral-800/80 p-4 rounded-full mb-4">
                  <Compass className="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
                </div>
                <h3 className="font-black text-lg text-slate-900 dark:text-neutral-100 mb-1 leading-snug">
                  {translateAppString('pulse.open_rooms_count', language, 0)}
                </h3>
                <p className="text-neutral-500 dark:text-neutral-400 text-xs font-semibold max-w-xs mb-6 leading-normal">
                  {language === 'de' ? 'Zurzeit gibt es keine offenen Aktivitäten in deiner Nähe.' : 'Currently there are no open activities in your area.'}
                </p>
                <Button
                  onClick={handleOpenCustomActivityModal}
                  className="h-11 px-6 rounded-xl bg-primary text-white font-bold text-xs uppercase tracking-wider active:scale-[0.985] flex items-center gap-1.5 shadow"
                >
                  <Plus className="h-4 w-4" />
                  {translateAppString('pulse.cta.create', language)}
                </Button>
              </div>
            )}
          </div>
        );
      };

      return (
        <div 
          className="max-w-[1536px] mx-auto w-full flex flex-col"
          aria-busy="false"
        >
          {renderList()}
        </div>
      );
    }

    // Derived State Model
    let feedState: DiscoverFeedState = 'success_with_results';
    const isError = !!activeError;

    const hasStructuredLocationFailure = !isLocationLoading && !userLocation;

    const hasTerminalActiveError =
      Boolean(activeFeedError) &&
      !activeFeedIsValidating &&
      !activeFeedIsInitialLoading;

    // Precedence Chain
    if (hasStructuredLocationFailure && !activeFeedHasUsableData && !isFavoritesCategory && !isMySpotsCategory) {
      feedState = 'location_unavailable';
    } else if (!placePolicy.ready && !placePolicy.error) {
      feedState = 'initial_loading';
    } else if (placePolicy.error) {
      feedState = 'complete_loading_failure';
    } else if (activeFeedIsInitialLoading && !activeFeedHasUsableData) {
      feedState = 'initial_loading';
    } else if (hasTerminalActiveError && !activeFeedHasUsableData) {
      feedState = 'complete_loading_failure';
    } else if (activeFeedHasUsableData && activeVisibleItemCount > 0) {
      feedState = 'success_with_results';
    } else if (activeVisibleItemCount === 0) {
      if (debouncedSearchQuery) {
        feedState = 'empty_search';
      } else if (activePremiumFilters.length > 0 || hasHiddenCategoryMatches) {
        feedState = 'empty_filters';
      } else if (maxDistance !== null) {
        feedState = 'empty_radius';
      } else {
        feedState = 'empty_generic';
      }
    } else {
      feedState = 'success_with_results';
    }

    const EmptySearchState = () => {
      let actionType: 'show_categories' | 'clear_search' | 'reset_filters' | 'increase_radius' | 'retry' | 'none' = 'none';
      if (hasHiddenCategoryMatches && !isCommunityCategory && !isMySpotsCategory) {
        actionType = 'show_categories';
      } else if (debouncedSearchQuery) {
        actionType = 'clear_search';
      } else if (activePremiumFilters.length > 0) {
        actionType = 'reset_filters';
      } else if (maxDistance !== null) {
        actionType = 'increase_radius';
      } else if (isError) {
        actionType = 'retry';
      }

      const getEmptyTitle = () => {
        if (feedState === 'empty_search') {
          return translateAppString('empty.no_search_matches', language);
        }
        if (isMySpotsCategory) {
          return language === 'de' ? 'Du nimmst zurzeit an keinen Spots teil.' : 'You are currently not participating in any spots.';
        }
        if (isCommunityCategory) {
          return translateAppString('empty.no_activities', language);
        }
        return translateAppString('empty.no_places', language);
      };

      const getEmptyDesc = () => {
        if (actionType === 'show_categories') {
          return language === 'de' ? 'Einige Kategorien sind ausgeblendet. Schalte sie über die Augen an den Kategoriebuttons wieder ein.' : 'Some categories are hidden. Use the eyes on the category buttons to show them again.';
        }
        if (actionType === 'clear_search') {
          return language === 'de' ? 'Entferne den Suchbegriff, um alle Ergebnisse zu sehen.' : 'Remove the search query to see all results.';
        }
        if (actionType === 'reset_filters') {
          return translateAppString('empty.adjust_filters', language);
        }
        if (actionType === 'increase_radius') {
          return language === 'de' ? 'Erhöhe den Suchradius, um Ergebnisse in der Umgebung zu finden.' : 'Increase the search radius to find nearby results.';
        }
        return language === 'de' ? 'Für die ausgewählten Kriterien liegen zurzeit keine Einträge vor.' : 'No entries available for the selected criteria.';
      };

      return (
        <div className="flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-12 animate-in fade-in duration-300">
          <div className="bg-slate-100/80 dark:bg-neutral-800/80 p-4 rounded-full mb-4">
            <Compass className="h-6 w-6 text-neutral-400 dark:text-neutral-500" />
          </div>
          <h3 className="font-black text-lg text-slate-900 dark:text-neutral-100 mb-1 leading-snug">
            {getEmptyTitle()}
          </h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-xs font-semibold max-w-xs mb-6 leading-normal">
            {getEmptyDesc()}
          </p>
          {actionType === 'show_categories' && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={showAllCategories} variant="outline" className="h-9 px-4 rounded-xl font-bold text-xs">
                {language === 'de' ? 'Kategorien wieder einblenden' : 'Show hidden categories'}
              </Button>
              {!isFavoritesCategory && !isReachingEnd && !hiddenCategoryIds.includes(activeTabId) && (
                <Button onClick={() => { setSize(prev => prev + 1); setVisibleCount(PLACES_PER_PAGE); }} disabled={activeFeedIsValidating} variant="outline" className="h-9 px-4 rounded-xl font-bold text-xs">
                  {language === 'de' ? 'Weitere Spots laden' : 'Load more spots'}
                </Button>
              )}
            </div>
          )}
          
          {actionType === 'clear_search' && (
            <Button 
              onClick={() => {
                clearSearch();
                setShouldFilterByName(false);
              }} 
              variant="outline" 
              className="h-9 px-4 rounded-xl font-bold text-xs active:scale-[0.985] transition-[color,background-color,border-color,transform,box-shadow] duration-200"
            >
              {translateAppString('empty.action.clear_search', language)}
            </Button>
          )}
          
          {actionType === 'reset_filters' && (
            <Button 
              onClick={() => setActivePremiumFilters([])} 
              variant="outline" 
              className="h-9 px-4 rounded-xl font-bold text-xs active:scale-[0.985] transition-[color,background-color,border-color,transform,box-shadow] duration-200"
            >
              {translateAppString('empty.action.reset_filters', language)}
            </Button>
          )}

          {actionType === 'increase_radius' && (
            <Button 
              onClick={increaseRadiusToNextOption} 
              variant="outline" 
              className="h-9 px-4 rounded-xl font-bold text-xs active:scale-[0.985] transition-[color,background-color,border-color,transform,box-shadow] duration-200"
            >
              {translateAppString('empty.action.increase_radius', language)}
            </Button>
          )}

          {actionType === 'retry' && (
            <Button 
              onClick={handleActiveFeedRetry} 
              disabled={activeFeedIsValidating}
              variant="outline" 
              className="h-9 px-4 rounded-xl font-bold text-xs active:scale-[0.985] transition-[color,background-color,border-color,transform,box-shadow] duration-200"
            >
              {translateAppString('empty.action.retry', language)}
            </Button>
          )}
        </div>
      );
    };

    if (feedState === 'initial_loading') {
      if (isCommunityCategory || isMySpotsCategory) {
        return (
          <div 
            className="p-3 sm:p-6 flex flex-col gap-3 sm:gap-6" 
            aria-busy="true" 
            role="region" 
            aria-label={translateAppString('loading.results', language)}
          >
            <FeaturedActivityCardSkeleton />
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-6">
              <ActivityCardSkeleton />
              <ActivityCardSkeleton />
              <ActivityCardSkeleton />
            </div>
          </div>
        );
      } else {
        return (
          <div 
            className="p-3 sm:p-6 flex flex-col gap-3 sm:gap-6" 
            aria-busy="true" 
            role="region" 
            aria-label={translateAppString('loading.results', language)}
          >
            <div className={cn(spotStyles.mobileList, 'grid auto-rows-auto grid-cols-1 gap-3 sm:gap-4 md:auto-rows-fr md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4')}>
              <PlaceCardSkeleton />
              <PlaceCardSkeleton />
              <PlaceCardSkeleton />
              <PlaceCardSkeleton />
            </div>
          </div>
        );
      }
    }

    if (feedState === 'complete_loading_failure') {
      return (
        <div className="flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-12" role="alert">
          <div className="bg-red-50 dark:bg-red-950/20 p-4 rounded-full mb-4">
            <X className="h-6 w-6 text-red-500" />
          </div>
          <h3 className="font-black text-lg text-slate-900 dark:text-neutral-100 mb-1">
            {translateAppString('error.connection_problem', language)}
          </h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-xs font-semibold max-w-xs mb-6">
            {language === 'de' ? 'Die Daten konnten nicht geladen werden.' : 'Failed to fetch directory data.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={handleActiveFeedRetry} disabled={activeFeedIsValidating} variant="outline">
              {translateAppString('empty.action.retry', language)}
            </Button>
            {!isCommunityCategory && !isMySpotsCategory && !cityName && (
              <Button type="button" onClick={() => setIsLocationSearchOpen(true)}>
                {language === 'de' ? 'Stadt auswählen' : 'Choose a city'}
              </Button>
            )}
          </div>
        </div>
      );
    }

    if (feedState === 'location_unavailable') {
      if (locationNoticeOpen) return null;
      return (
        <div className="flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-12" role="alert">
          <div className="bg-amber-50 dark:bg-amber-950/20 p-4 rounded-full mb-4">
            <MapPin className="h-6 w-6 text-amber-500" />
          </div>
          <h3 className="font-black text-lg text-slate-900 dark:text-neutral-100 mb-1">
            {translateAppString('error.location_unavailable', language)}
          </h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm max-w-xs mb-5">
            {language === 'de'
              ? 'Wähle eine Stadt, um dort Spots zu entdecken.'
              : 'Choose a city to discover spots there.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => setIsLocationSearchOpen(true)}>
              {language === 'de' ? 'Stadt auswählen' : 'Choose a city'}
            </Button>
            <Button type="button" onClick={handleUseDeviceLocation} variant="outline">
              {language === 'de' ? 'Standort erneut ermitteln' : 'Find my location again'}
            </Button>
          </div>
        </div>
      );
    }

    if (feedState === 'empty_search' || feedState === 'empty_filters' || feedState === 'empty_radius' || feedState === 'empty_generic') {
      return <EmptySearchState />;
    }

    const renderList = () => {
        if (isFavoritesCategory) {
          if (finalFeedPlaces.length === 0) {
            return <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10 text-center h-full"><div className="bg-primary/10 p-6 rounded-3xl"><Bookmark className="h-12 w-12 text-primary" /></div><h2 className="">{language === "de" ? "Noch keine Favoriten" : "No favorites yet"}</h2></div>;
          }
          return (
            <div className={cn(spotStyles.mobileList, 'p-3 sm:p-6 grid auto-rows-auto grid-cols-1 gap-3 sm:gap-4 md:auto-rows-fr md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4')}>
              {finalFeedPlaces.map(place => {
                const live = placesMetaMap[place.id];
                const placeObj = place;
                return (
                  <div key={place.id} className="grid min-w-0">
                    <PlaceCard 
                      place={placeObj} 
                      activityPreview={placeActivityPreviews.get(placeObj.id)}
                      activityPreviewLoading={isCommunityLoading || Boolean(communityError)}
                      onClick={() => handlePlaceSelect(placeObj)} 
                      onAddActivity={() => handleOpenActivityModal(placeObj)} 
                      upvotes={live ? live.upvotes : (placeObj.upvotes || 0)}
                      downvotes={live ? live.downvotes : (placeObj.downvotes || 0)}
                      userVote={live ? (user ? (live.userVotes?.[user.uid] || 'none') : 'none') : (user ? (placeObj.userVotes?.[user.uid] || 'none') : 'none')}
                      activityCount={live ? live.activityCount : ((placeObj as any).activityCount || 0)}
                      isFavorite={checkIsFavorite(place.id)}
                      onVote={(type) => handleVotePlace(place.id, type, placeObj)}
                      onBookmarkToggle={() => handleBookmarkTogglePlace(placeObj)}
                      role={userProfile?.role}
                      weightedUpvotes={live ? live.weightedUpvotes : (placeObj.upvotes || 0)}
                      weightedDownvotes={live ? live.weightedDownvotes : (placeObj.downvotes || 0)}
                    />
                  </div>
                );
              })}
            </div>
          );
        }

        if (isCommunityCategory || isMySpotsCategory) {
          const activitiesList = isMySpotsCategory ? visibleMySpotsActivities : visibleCommunityActivities;
          const visibleSlice = activitiesList.slice(0, visibleCount);
          const featuredActivity = visibleSlice[0] ?? null;
          const standardActivities = visibleSlice.slice(1);
          
          return (
            <div className="p-3 sm:p-6 flex flex-col gap-3 sm:gap-6">
              {featuredActivity && (
                <div className="w-full">
                  <FeaturedActivityCard 
                    activity={featuredActivity as any} 
                    user={user} 
                    onJoin={handleJoin} 
                    hasRequested={requestedActivityIds[featuredActivity.id!]}
                  />
                </div>
              )}
              {standardActivities.length > 0 && (
                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-6">
                  {standardActivities.map((item) => (
                    <div key={item.id} className="min-h-[210px] w-full">
                      <ActivityListItem 
                        activity={item as any} 
                        user={user} 
                        onJoin={handleJoin} 
                        hasRequested={requestedActivityIds[item.id!]}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        }
        
        const featuredPlace = finalFeedPlaces[0] ?? null;
        const standardPlaces = finalFeedPlaces.slice(1);
        
        const displayFeedItems = deriveFeedDisplayItems({
          places: standardPlaces,
          isMobile,
          gridColumns,
          activeTabId,
          activeCategory,
          searchQuery: debouncedSearchQuery,
          activePremiumFilters,
          isOpenRoomsMode,
        });

        return (
          <div className={cn(spotStyles.mobileList, 'p-3 sm:p-6 grid auto-rows-auto grid-cols-1 gap-3 sm:gap-4 md:auto-rows-fr md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4')}>
            {featuredPlace && (
              <div className="grid min-w-0">
                {(() => {
                  const live = placesMetaMap[featuredPlace.id];
                  return (
                    <FeaturedPlaceCard 
                      place={featuredPlace} 
                      activityPreview={placeActivityPreviews.get(featuredPlace.id)}
                      activityPreviewLoading={isCommunityLoading || Boolean(communityError)}
                      onClick={() => handlePlaceSelect(featuredPlace)} 
                      onAddActivity={() => handleOpenActivityModal(featuredPlace)} 
                      upvotes={live ? live.upvotes : (featuredPlace.upvotes || 0)}
                      downvotes={live ? live.downvotes : (featuredPlace.downvotes || 0)}
                      userVote={live ? (user ? (live.userVotes?.[user.uid] || 'none') : 'none') : (user ? (featuredPlace.userVotes?.[user.uid] || 'none') : 'none')}
                      activityCount={live ? live.activityCount : ((featuredPlace as any).activityCount || 0)}
                      isFavorite={checkIsFavorite(featuredPlace.id)}
                      onVote={(type) => handleVotePlace(featuredPlace.id, type, featuredPlace)}
                      onBookmarkToggle={() => handleBookmarkTogglePlace(featuredPlace)}
                      role={userProfile?.role}
                      weightedUpvotes={live ? live.weightedUpvotes : (featuredPlace.upvotes || 0)}
                      weightedDownvotes={live ? live.weightedDownvotes : (featuredPlace.downvotes || 0)}
                    />
                  );
                })()}
              </div>
            )}
            {displayFeedItems.length > 0 && (
              <>
                {displayFeedItems.map((item) => {
                  if (item.type === 'ad') {
                    return (
                      <div key={item.id} className="grid min-w-0">
                        <AdCard adIndex={item.adIndex} />
                      </div>
                    );
                  }
                  const place = item.place;
                  const live = placesMetaMap[place.id];
                  return (
                    <div key={place.id} className="grid min-w-0">
                      <PlaceCard 
                        place={place} 
                        activityPreview={placeActivityPreviews.get(place.id)}
                        activityPreviewLoading={isCommunityLoading || Boolean(communityError)}
                        onClick={() => handlePlaceSelect(place)} 
                        onAddActivity={() => handleOpenActivityModal(place)} 
                        upvotes={live ? live.upvotes : (place.upvotes || 0)}
                        downvotes={live ? live.downvotes : (place.downvotes || 0)}
                        userVote={live ? (user ? (live.userVotes?.[user.uid] || 'none') : 'none') : (user ? (place.userVotes?.[user.uid] || 'none') : 'none')}
                        activityCount={live ? live.activityCount : ((place as any).activityCount || 0)}
                        isFavorite={checkIsFavorite(place.id)}
                        onVote={(type) => handleVotePlace(place.id, type, place)}
                        onBookmarkToggle={() => handleBookmarkTogglePlace(place)}
                        role={userProfile?.role}
                        weightedUpvotes={live ? live.weightedUpvotes : (place.upvotes || 0)}
                        weightedDownvotes={live ? live.weightedDownvotes : (place.downvotes || 0)}
                      />
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      };

      const isResultsRegionBusy =
        (activeFeedIsInitialLoading && !activeFeedHasUsableData) ||
        activeFeedIsFetchingNextPage ||
        (activeFeedIsValidating && !activeFeedHasUsableData);

      return (
        <div 
          className="max-w-[1536px] mx-auto w-full flex flex-col"
          aria-busy={isResultsRegionBusy ? "true" : "false"}
        >
          <div className="sr-only" role="status" aria-live="polite">
            {isResultsRegionBusy ? (
              activeFeedIsFetchingNextPage
                ? translateAppString('loading.results_more', language)
                : translateAppString('loading.results', language)
            ) : ''}
          </div>
          {renderList()}
          {isFetchingNextPage && !isReachingEnd && (
            <div className={cn('p-3 sm:p-6 grid gap-3', isCommunityCategory ? 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 sm:gap-6' : [spotStyles.mobileList, 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 sm:gap-4'])}>
              {isCommunityCategory ? <ActivityCardSkeleton /> : <PlaceCardSkeleton />}
            </div>
          )}
          {!isReachingEnd && !isLoadingInitialData && !debouncedSearchQuery && !isOpenRoomsMode && (
            <div className="relative flex justify-center px-3 pb-4 sm:px-6">
              <div ref={lastElementRef} className="absolute top-0 h-1 w-full" aria-hidden="true" />
              <Button type="button" variant="outline" onClick={() => { void handleLoadMoreFeed(); }} disabled={isFetchingNextPage || isValidating} className="h-11 rounded-lg text-xs">
                {isFetchingNextPage || isValidating ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
                {language === 'de' ? 'Weitere Spots laden' : 'Load more spots'}
              </Button>
            </div>
          )}
        </div>
      );
  };

  return (
    <>
      <div className="flex flex-col h-full bg-transparent relative">
        <AppHeader
          appearance="flat"
          className="!pb-2"
          headerIdentityTutorialId="header-profile-identity"
          headerTutorialId="header-feed"
          icon={
            <Link href="/profile" className="shrink-0">
              <ProfileAvatar
                className="h-9 w-9 transition-transform active:scale-95 cursor-pointer"
                photoURL={userProfile?.photoURL}
                displayName={userProfile?.displayName}
                isPremium={isPremiumActive(userProfile)}
                isCreator={userProfile?.isCreator}
                isSupporter={userProfile?.isSupporter}
              />
            </Link>
          }
          title={language === "de" ? `Hallo, ${formatFirstName(userProfile?.displayName, 'Du')} 👋` : `Hi, ${formatFirstName(userProfile?.displayName, 'You')} 👋`}
        >
          <div className="mx-auto flex w-full max-w-[1536px] flex-col gap-2">
            {/* Mobile Layout (< 768px): Exact existing stacked layout */}
            <div className="flex flex-col gap-1 md:hidden">
              {/* Location Row */}
              <div className="px-4 sm:px-6 flex items-center justify-start">
                <button type="button" data-tutorial-id="header-location" onClick={() => setIsLocationSearchOpen(true)} className="flex min-h-10 max-w-full min-w-0 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:bg-accent">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span aria-live="polite" className="truncate text-xs font-semibold text-foreground">{locationLabel}</span>
                  {planningState.isPlanning && (
                    <span
                      role="button"
                      aria-label="Manuellen Standort zurücksetzen"
                      title="Standort zurücksetzen"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleUseDeviceLocation();
                      }}
                      className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-neutral-750 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors font-bold text-[11px] leading-none shrink-0"
                    >
                      ×
                    </span>
                  )}
                  <ChevronDown className="h-3 w-3 text-neutral-400 shrink-0" />
                </button>
              </div>

              {/* Search & Radius Row */}
              <div className="px-4 sm:px-6">
                <div className="flex w-full max-w-2xl items-center gap-1 rounded-xl bg-muted/65 focus-within:ring-2 focus-within:ring-primary/35">
                  <form onSubmit={handleSearchSubmit} className="relative flex min-w-0 flex-1" aria-busy={isSearching}>
                    <Input 
                      type="search" enterKeyHint="search"
                      id="search-input"
                      aria-label={language === "de" ? "Aktivitätssuche" : "Activity search"}
                      placeholder={language === "de" ? "Was möchtest du unternehmen?" : "What do you want to do?"} 
                      value={searchQuery} 
                      onChange={handleSearchInput} 
                      disabled={false}
                      className={cn('h-11 w-full border-0 bg-transparent pl-3 text-base sm:text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0', searchQuery ? 'pr-[4.5rem]' : 'pr-11')}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label={language === "de" ? "Suche löschen" : "Clear search"}
                        onClick={clearSearch}
                        className="absolute right-11 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors rounded-full"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <Button type="submit" variant="ghost" size="icon" aria-label={language === 'de' ? 'Suche starten' : 'Search'} className="absolute right-0 top-0 h-11 w-11 rounded-lg text-muted-foreground hover:text-foreground">
                      {isSearching ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
                    </Button>
                  </form>
                  <div className="relative group shrink-0">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" aria-label={language === 'de' ? 'Radius ändern' : 'Change radius'} className="group h-11 gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">{maxDistance === null ? (language === 'de' ? 'Überall' : 'Everywhere') : `${maxDistance} km`} <ChevronDown className="h-3.5 w-3.5 opacity-60 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="w-56 p-4 rounded-3xl border-none shadow-2xl">
                        <div className="space-y-4">
                          <div className="flex justify-between items-center"><span className="text-xs font-black uppercase text-slate-400">{language === 'de' ? 'Radius' : 'Radius'}</span><span className="text-sm font-black">{maxDistance === null ? '∞' : `${maxDistance} km`}</span></div>
                          <input type="range" min="1" max="100" value={maxDistance || 100} onChange={(e) => setMaxDistance(parseInt(e.target.value) === 100 ? null : parseInt(e.target.value))} className="w-full h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-emerald-500" />
                          <div className="grid grid-cols-4 gap-2">{[5, 10, 25, null].map((r) => <button key={r === null ? 'all' : r} onClick={() => setMaxDistance(r)} className={cn("py-2 rounded-xl text-[10px] font-black transition-all", maxDistance === r ? "bg-emerald-500 text-white" : "bg-slate-50 text-slate-400 hover:bg-slate-100")}>{r === null ? 'Alle' : `${r}k`}</button>)}</div>
                        </div>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop Layout (>= 768px): Unified Desktop Search Bar */}
            <div className="hidden md:block px-4 sm:px-6">
              <DesktopSearchBar
                cityName={locationLabel}
                isPlanningLocation={planningState.isPlanning}
                onOpenLocationDialog={() => setIsLocationSearchOpen(true)}
                onResetPlanningLocation={handleUseDeviceLocation}
                searchQuery={searchQuery}
                onSearchQueryChange={handleSearchInput}
                onClearSearch={clearSearch}
                onSearchSubmit={handleSearchSubmit}
                isSearching={isSearching}
                maxDistance={maxDistance}
                onMaxDistanceChange={setMaxDistance}
                language={language}
              />
            </div>

            <div className="px-4 empty:hidden sm:px-6">
              <SearchIntentFilters draft={searchQuery} submitted={!!submittedSearchQuery && searchQuery.trim() === submittedSearchQuery && !isSearching}
                intent={submittedSearchQuery ? { categories: activeCategory, filterByName: shouldFilterByName, radiusKm: searchRadiusKm, source: searchSource } : null}
                language={language} onClear={clearSearch} onRemoveRadius={() => setSearchRadiusKm(null)}
                onRemoveCategory={tag => {
                  const remaining = activeCategory.filter(category => category !== tag);
                  setActiveCategory(remaining);
                  if (!remaining.length) { setDebouncedSearchQuery(''); setShouldFilterByName(false); }
                }} />
            </div>
            {/* Category Filters */}
            <div className="px-4 sm:px-6">
              <CategoryFilters 
                presentation="panel"
                toolbar={{
                  title: !isOpenRoomsMode && !isCommunityCategory && !isMySpotsCategory && !isFavoritesCategory ? (language === 'de' ? 'Spots entdecken' : 'Discover spots') : undefined,
                  actions: !isOpenRoomsMode && !isCommunityCategory && !isMySpotsCategory ? <FeedSortSelect compact value={sortBy} language={language} onChange={value => {
                    setSortBy(value);
                    setVisibleCount(PLACES_PER_PAGE);
                  }} /> : undefined,
                }}
                activeCategory={activeCategory} 
                activeTabId={activeTabId} 
                onCategoryChange={handleCategoryChange} 
                isOpenRoomsMode={isOpenRoomsMode}
                onOpenRoomsChange={setIsOpenRoomsMode}
                hasJoinedSpots={hasJoinedSpots}
                hiddenCategoryIds={hiddenCategoryIds}
                visibilityReady={categoryVisibilityReady}
                onToggleCategoryVisibility={toggleCategoryVisibility}
                onShowAllCategories={showAllCategories}
              />
            </div>
          </div>
        </AppHeader>
        <main className="flex-1 min-h-0 w-full overflow-y-auto pb-bottom-nav-safe">
          <div className="mx-auto w-full max-w-[1536px]">
            <div className="px-4 sm:px-6" data-tutorial-id="feed-intro">
                {renderPulseHero()}
              </div>
            {!submittedSearchQuery && !isFavoritesCategory && !isMySpotsCategory && !isOpenRoomsMode && (
              <div className="mt-2 px-4 sm:px-6">
                <ActivityIdeas language={language} onSelect={handleStartActivityIdea} />
              </div>
            )}
            <div ref={discoverFeedRef} id="discover-feed" data-tutorial-id="feed-main" className="scroll-mt-24">
              {!isOpenRoomsMode && !isCommunityCategory && !isMySpotsCategory && feedPreferencesSyncError && (
                <div className="px-3 sm:px-6 pt-1 sm:pt-2">
                  {feedPreferencesSyncError && <div role="alert" className="text-xs text-amber-600 dark:text-amber-400">
                    <p>{language === 'de' ? 'Auswahl lokal gespeichert. Kontosynchronisierung fehlgeschlagen.' : 'Choice saved locally. Account synchronization failed.'}</p>
                    <button type="button" className="underline mt-1" onClick={retryFeedPreferencesSync}>{language === 'de' ? 'Erneut versuchen' : 'Try again'}</button>
                  </div>}
                </div>
              )}
              {renderContent()}
              {(recommendations.length > 0 || displayData?.some(page => page?._catalog)) && (
                <p className="px-3 sm:px-6 py-3 text-xs text-muted-foreground">
                  {language === 'de' ? 'Ortsdaten: ' : 'Place data: '}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap</a>
                  {' · '}<a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer" className="underline">Powered by Geoapify</a>
                </p>
              )}
            </div>
          </div>
        </main>
      </div>

      <div className="fixed bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom,0px)+16px)] right-4 z-40 sm:right-6 lg:bottom-6">
        <Button
          data-tutorial-id="nav-create"
          aria-label={language === 'de' ? 'Aktivität erstellen' : 'Create activity'}
          className="h-14 w-14 gap-2 rounded-2xl border-0 bg-primary p-0 text-primary-foreground shadow-[0_4px_16px_rgba(0,0,0,0.16)] transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400 motion-reduce:transform-none motion-reduce:transition-none lg:h-12 lg:w-auto lg:px-4"
          onClick={handleOpenCustomActivityModal}
        >
          <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          <span className="hidden text-sm font-semibold lg:inline">{language === 'de' ? 'Erstellen' : 'Create'}</span>
        </Button>
      </div>

      <Dialog open={!!selectedPlace && placePolicy.isVisible(selectedPlace)} onOpenChange={(open) => !open && handleDialogClose()}>
        <DialogContent className="p-0 sm:p-0 w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] max-w-2xl h-auto max-h-[min(88dvh,620px)] flex flex-col min-h-0 gap-0 overflow-hidden border border-slate-200 dark:border-white/10 outline-none rounded-3xl bg-white dark:bg-card" hideCloseButton>
          <DialogTitle className="sr-only">{selectedPlace?.name || (language === 'de' ? 'Ort Details' : 'Place Details')}</DialogTitle>
          <DialogDescription className="sr-only">{language === 'de' ? 'Details zum ausgewählten Ort' : 'Details about the selected place'}</DialogDescription>
          {selectedPlace && <PlaceDetails place={selectedPlace} onClose={handleDialogClose} onCreateActivity={() => setActivityModalPlace(selectedPlace)} />}
        </DialogContent>
      </Dialog>
      <CreateActivityDialog 
        place={activityModalPlace === 'custom' ? null : activityModalPlace as Place} 
        open={!!activityModalPlace} 
        onOpenChange={(open) => {
          if (!open) {
            setActivityModalPlace(null);
            setPresetTitle('');
            setPresetCategory(undefined);
          }
        }} 
        onCreateActivity={handleCreateActivity}
        initialTitle={presetTitle}
        initialCategory={presetCategory}
      />
      <LocationSearchDialog 
        open={isLocationSearchOpen} 
        onOpenChange={setIsLocationSearchOpen} 
        onUseDeviceLocation={handleUseDeviceLocation}
        isPremium={true}
        onOpenPremiumUpgrade={() => setIsPremiumUpsellOpen(true)}
      />
      <PremiumUpgradeModal
        isOpen={isPremiumUpsellOpen}
        onClose={() => setIsPremiumUpsellOpen(false)}
      />
      <FeedTutorialDialogListener activityModalPlace={activityModalPlace} />
    </>
  );
}

function FeedTutorialDialogListener({ activityModalPlace }: { activityModalPlace: any }) {
  const { onDialogOpen } = useAppTutorial();
  useEffect(() => {
    if (activityModalPlace) {
      onDialogOpen(true);
    }
  }, [activityModalPlace, onDialogOpen]);
  return null;
}

export default function Home() {
  return <HomeContent />;
}

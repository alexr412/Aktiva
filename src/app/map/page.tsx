'use client';

import React, { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import type { Place, Activity } from '@/lib/types';
import type { SelectedMapEntity } from '@/components/map/map-types';
import { useDiscoverPlaces } from '@/hooks/use-discover-places';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { useFriendRadar } from '@/hooks/use-friend-radar';
import { useFavorites } from '@/contexts/favorites-context';
import { useLocation } from '@/contexts/location-context';
import { usePlanningMode } from '@/contexts/planning-mode-context';
import { extractCoordinates } from '@/lib/geo-utils';
import { createActivity, joinActivity, votePlace } from '@/lib/firebase/firestore';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { PlaceDetails } from '@/components/activa/place-details';
import { CreateActivityDialog } from '@/components/activa/create-activity-dialog';
import { ActivityInfoSheet } from '@/components/activa/activity-info-sheet';
import type { CallableActivityPayload } from '@/features/activities/create/activity-payload';
import { LocationSearchDialog } from '@/components/common/LocationSearchDialog';
import { DesktopNav } from '@/components/desktop-nav';
import { AppHeader } from '@/components/app-header';
import { ChevronDown, MapPin, Plus, Loader2, MapPinned } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

const ActivaMap = dynamic(() => import('@/components/map/activa-map').then((mod) => mod.ActivaMap), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-neutral-900">
      <div className="relative w-12 h-12 animate-pulse mb-2">
        <Image src="/assets/logo-heart.png" alt="Activa" fill sizes="48px" className="object-contain" />
      </div>
      <span className="text-xs font-bold text-slate-500 dark:text-neutral-400">Karte wird geladen...</span>
    </div>
  ),
});

export default function MapPage() {
  const language = useLanguage();
  const { user } = useAuth();
  const { checkIsFavorite, addFavorite, removeFavorite } = useFavorites();
  const { requestLocation, gateState, position } = useLocation();
  const { planningState, exitPlanningMode } = usePlanningMode();
  const planningDestination = planningState.isPlanning ? planningState.destination : null;
  const deviceLocation = gateState === 'granted' ? extractCoordinates(position) : null;
  const { enabled: radarEnabled, nearbyFriends } = useFriendRadar();

  const {
    places,
    communityActivities,
    userLocation,
    cityName,
    maxDistance,
  } = useDiscoverPlaces();

  const [selectedMapEntity, setSelectedMapEntity] = useState<SelectedMapEntity>(null);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [activityModalPlace, setActivityModalPlace] = useState<Place | 'custom' | null>(null);
  const [isLocationSearchOpen, setIsLocationSearchOpen] = useState(false);

  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 1024;
    }
    return false;
  });

  React.useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSelectMapEntity = (entity: SelectedMapEntity) => {
    setSelectedMapEntity(entity);
  };

  const handlePlaceSelect = (place: Place) => {
    setSelectedPlace(place);
  };

  const handleDialogClose = () => {
    setSelectedPlace(null);
  };

  const handleToggleFavorite = (place: Place) => {
    if (checkIsFavorite(place.id)) {
      removeFavorite(place.id);
    } else {
      addFavorite(place);
    }
  };

  const handleCreateActivity = async (submission: CallableActivityPayload): Promise<boolean> => {
    if (!user) return false;
    try {
      await createActivity(submission);
      setActivityModalPlace(null);
      return true;
    } catch (e) {
      console.error('Failed to create activity:', e);
      return false;
    }
  };

  const handleJoin = async (activity: Activity) => {
    if (!user || !activity.id) return false;
    try {
      await joinActivity(activity.id, user);
      return true;
    } catch (e) {
      console.error('Failed to join activity:', e);
      return false;
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-var(--bottom-nav-height,66px))] lg:h-dvh w-full bg-slate-50 dark:bg-neutral-950 relative overflow-hidden">
      {/* Viewport Header */}
      <AppHeader
        headerTutorialId="header-map"
        className="shrink-0 z-20"
        title={
          <span className="flex items-center gap-2">
            {language === 'de' ? 'Karte' : 'Map'}
            <MapPinned className="h-5 w-5 text-emerald-500 shrink-0" />
          </span>
        }
      >
        <div className="px-4 sm:px-6 flex items-center justify-start">
          <button
            onClick={() => setIsLocationSearchOpen(true)}
            className="flex items-center gap-1.5 bg-slate-100 dark:bg-neutral-800/50 py-1.5 px-3.5 rounded-full transition-all hover:bg-slate-200 dark:hover:bg-neutral-800 max-w-full min-w-0"
          >
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-[10px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest truncate">
              {cityName}
            </span>
            <ChevronDown className="h-3 w-3 text-neutral-400 shrink-0" />
          </button>
        </div>
      </AppHeader>

      {/* Main Map Viewport */}
      <main className="flex-1 w-full relative overflow-hidden">
        <ActivaMap
          places={places}
          communityActivities={communityActivities}
          nearbyFriends={radarEnabled ? nearbyFriends : []}
          userLocation={userLocation}
          deviceLocation={deviceLocation}
          planningDestination={planningDestination}
          onChooseLocation={() => setIsLocationSearchOpen(true)}
          maxDistance={maxDistance}
          language={language}
          isMobile={isMobile}
          selectedEntity={selectedMapEntity}
          onSelectEntity={handleSelectMapEntity}
          onCreateActivity={(place) => setActivityModalPlace(place)}
          onJoinActivity={handleJoin}
          onPlaceSelect={handlePlaceSelect}
          onActivitySelect={setSelectedActivity}
          checkIsFavoriteProp={checkIsFavorite}
          onToggleFavorite={handleToggleFavorite}
        />

        {/* Create Activity Floating Action Button */}
        <div className="fixed bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom,0px)+16px)] right-4 z-40 sm:right-6 lg:bottom-6">
          <Button
            className="h-14 w-14 gap-2 rounded-2xl border-0 bg-primary p-0 text-primary-foreground shadow-[0_4px_16px_rgba(0,0,0,0.16)] transition-[background-color,transform] duration-150 hover:bg-primary/90 active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400 motion-reduce:transform-none motion-reduce:transition-none lg:h-12 lg:w-auto lg:px-4"
            onClick={() => setActivityModalPlace('custom')}
            aria-label={language === 'de' ? 'Aktivität erstellen' : 'Create activity'}
          >
            <Plus className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            <span className="hidden text-sm font-semibold lg:inline">{language === 'de' ? 'Erstellen' : 'Create'}</span>
          </Button>
        </div>
      </main>

      {/* Location Search Modal */}
      <LocationSearchDialog
        open={isLocationSearchOpen}
        onOpenChange={setIsLocationSearchOpen}
        onUseDeviceLocation={() => {
          if (planningState.isPlanning) exitPlanningMode();
          requestLocation({ interactive: true });
        }}
      />

      {/* Mobile Place Details Sheet */}
      {isMobile ? (
        <Sheet open={!!selectedPlace} onOpenChange={(open) => !open && handleDialogClose()}>
          <SheetContent side="bottom" className="p-0 h-[92dvh] w-full border-none rounded-t-3xl overflow-hidden outline-none" hideCloseButton>
            <SheetHeader className="sr-only">
              <SheetTitle>{selectedPlace?.name}</SheetTitle>
            </SheetHeader>
            <div className="h-full w-full">
              {selectedPlace && (
                <PlaceDetails
                  place={selectedPlace}
                  onClose={handleDialogClose}
                  onCreateActivity={() => setActivityModalPlace(selectedPlace)}
                />
              )}
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        /* Desktop Place Details Dialog */
        <Dialog open={!!selectedPlace} onOpenChange={(open) => !open && handleDialogClose()}>
          <DialogContent className="p-0 sm:p-0 w-[calc(100vw-2rem)] max-w-2xl h-auto max-h-[min(82dvh,620px)] flex flex-col min-h-0 gap-0 overflow-hidden border border-slate-200 dark:border-white/10 outline-none rounded-3xl bg-white dark:bg-card" hideCloseButton>
            <DialogTitle className="sr-only">{selectedPlace?.name || 'Ort Details'}</DialogTitle>
            <DialogDescription className="sr-only">Details zum ausgewählten Ort</DialogDescription>
            {selectedPlace && (
              <PlaceDetails
                place={selectedPlace}
                onClose={handleDialogClose}
                onCreateActivity={() => setActivityModalPlace(selectedPlace)}
              />
            )}
          </DialogContent>
        </Dialog>
      )}

      {/* Selected Activity Details */}
      <ActivityInfoSheet
        activity={selectedActivity}
        open={!!selectedActivity}
        onOpenChange={(open) => !open && setSelectedActivity(null)}
        onJoin={handleJoin}
      />

      {/* Create Activity Dialog */}
      <CreateActivityDialog
        place={activityModalPlace === 'custom' ? null : activityModalPlace}
        open={!!activityModalPlace}
        onOpenChange={(open) => !open && setActivityModalPlace(null)}
        onCreateActivity={handleCreateActivity}
      />
    </div>
  );
}

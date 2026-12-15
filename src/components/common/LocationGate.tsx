'use client';

import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { usePlanningMode } from '@/contexts/planning-mode-context';
import { useLocation } from '@/contexts/location-context';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { LocationSearchDialog } from './LocationSearchDialog';
import { needsLocationForRoute } from '@/lib/location-gate-routes';
import { getLocationPermissionInstructions } from '@/lib/device-detection';
import { MapPin, Navigation, Loader2, X, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const DISMISSED_KEY = 'activa_location_notice_dismissed';
const LocationNoticeContext = createContext(false);

/** Page empty states stay silent while the shared location dialog is already visible. */
export function useLocationNoticeOpen() {
  return useContext(LocationNoticeContext);
}

export function LocationGate({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const language = useLanguage();
  const de = language === 'de';
  const { user, userProfile, loading: authLoading } = useAuth();
  const { planningState } = usePlanningMode();
  const { gateState, needsLocationGate, errorMessage, requestLocation, position } = useLocation();
  const [manualSearchOpen, setManualSearchOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISSED_KEY) === 'true'); } catch {}
    setHydrated(true);
  }, []);

  const destination = planningState.isPlanning ? planningState.destination : null;
  const hasManualLocation = !!destination && Number.isFinite(destination.lat) && Number.isFinite(destination.lng);

  useEffect(() => {
    // A successful choice starts a new episode if location is later turned off again.
    if ((gateState === 'granted' && position) || hasManualLocation) {
      setDismissed(false);
      try { sessionStorage.removeItem(DISMISSED_KEY); } catch {}
    }
  }, [gateState, position, hasManualLocation]);

  const dismiss = () => {
    setDismissed(true);
    try { sessionStorage.setItem(DISMISSED_KEY, 'true'); } catch {}
  };

  const publicRoute = ['/login', '/signup', '/terms', '/privacy', '/imprint', '/licenses', '/accessibility', '/cancellation'].includes(pathname)
    || /^\/activit(?:y|ies)\/[^/]+\/invite$/.test(pathname);
  const isRequesting = gateState === 'requesting';
  const isDenied = gateState === 'denied';
  const open = hydrated && !!user && !!userProfile?.onboardingCompleted && !authLoading
    && !publicRoute && needsLocationForRoute(pathname) && needsLocationGate
    && !hasManualLocation && !dismissed && !manualSearchOpen;
  const instructions = getLocationPermissionInstructions(language);
  const description = gateState === 'error' && errorMessage
    ? errorMessage
    : isDenied
      ? (de ? 'Der Standortzugriff ist ausgeschaltet. Wähle einfach eine Stadt, um Spots und Treffen zu entdecken.' : 'Location access is off. Choose a city to discover places and meetups.')
      : (de ? 'Wähle eine Stadt oder nutze deinen aktuellen Standort. Du entscheidest, wo du etwas entdecken möchtest.' : 'Choose a city or use your current location. You decide where to explore.');

  return (
    <LocationNoticeContext.Provider value={open || manualSearchOpen}>
      {children}
      <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) dismiss(); }}>
        <DialogContent hideCloseButton className="w-[calc(100vw-2rem)] max-w-md gap-0 overflow-y-auto rounded-3xl border-border bg-background p-6 text-foreground sm:p-8 max-h-[85dvh]">
          <button type="button" onClick={dismiss} aria-label={de ? 'Hinweis schließen' : 'Close notice'} className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="h-5 w-5" />
          </button>
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><MapPin className="h-6 w-6" /></div>
          <DialogHeader className="space-y-3 text-left">
            <DialogTitle className="pr-4 text-2xl font-bold tracking-tight">{de ? 'Wo möchtest du loslegen?' : 'Where would you like to explore?'}</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-muted-foreground">{description}</DialogDescription>
          </DialogHeader>
          {isDenied && (
            <details className="mt-5 text-sm text-muted-foreground">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-2 font-medium text-foreground">
                <ChevronDown className="h-4 w-4" />{de ? 'Standortzugriff aktivieren' : 'Enable location access'}
              </summary>
              <ol className="list-decimal space-y-2 pl-5 pt-2 text-xs leading-relaxed">
                {instructions.steps.slice(0, -1).map(step => <li key={step}>{step}</li>)}
                <li>{de ? 'Kehre zu Activa zurück und tippe auf „Aktuellen Standort verwenden“.' : 'Return to Activa and tap “Use current location”.'}</li>
              </ol>
            </details>
          )}
          <div className="mt-6 space-y-3">
            <Button type="button" onClick={() => setManualSearchOpen(true)} className="h-12 w-full gap-2 rounded-xl font-semibold"><MapPin className="h-4 w-4" />{de ? 'Stadt wählen' : 'Choose a city'}</Button>
            <Button type="button" variant="outline" disabled={isRequesting} onClick={() => requestLocation({ interactive: true })} className="h-12 w-full gap-2 rounded-xl font-semibold">
              {isRequesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
              {isRequesting ? (de ? 'Standort wird geprüft …' : 'Checking location …') : (de ? 'Aktuellen Standort verwenden' : 'Use current location')}
            </Button>
            <Button type="button" variant="ghost" onClick={dismiss} className="h-11 w-full rounded-xl text-muted-foreground">{de ? 'Später entscheiden' : 'Decide later'}</Button>
          </div>
          <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">{de ? 'Chats und dein Profil kannst du auch ohne Standort nutzen.' : 'You can use chats and your profile without location access.'}</p>
        </DialogContent>
      </Dialog>
      <LocationSearchDialog open={manualSearchOpen} onOpenChange={setManualSearchOpen} />
    </LocationNoticeContext.Provider>
  );
}

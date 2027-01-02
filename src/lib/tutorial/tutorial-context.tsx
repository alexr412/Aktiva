'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSearchParams, usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/use-language';
import { updateUserProfile } from '@/lib/firebase/firestore';
import { CURRENT_APP_TUTORIAL_VERSION, TUTORIAL_STEPS, type TutorialAction } from './tutorial-config';

interface AppTutorialContextType {
  isActive: boolean;
  stepIndex: number;
  dialogOpen: boolean;
  nextStep: () => void;
  prevStep: () => void;
  skipTutorial: () => void;
  onDialogChange: (action: TutorialAction, open: boolean) => void;
}

const AppTutorialContext = createContext<AppTutorialContextType | null>(null);

function SearchParamReplayListener({ onReplayDetected }: { onReplayDetected: () => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    if (searchParams.get('tutorial') === 'replay') onReplayDetected();
  }, [searchParams, onReplayDetected]);
  return null;
}

export function AppTutorialProvider({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading: authLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const language = useLanguage();

  const [isActive, setIsActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [isReplay, setIsReplay] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const completionStarted = useRef(false);
  const hasStarted = useRef(false);

  const handleReplayDetected = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('tutorial') !== 'replay') return;

    hasStarted.current = true;
    setIsReplay(true);
    setStepIndex(0);
    setDialogOpen(false);
    setIsActive(true);
    url.searchParams.delete('tutorial');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);

  const isOnboardingOrPublicRoute =
    /^\/(admin|login|signup|reset-password|onboarding)(\/|$)/.test(pathname) ||
    ['/imprint', '/terms', '/privacy', '/licenses', '/cancellation', '/accessibility'].includes(pathname);

  useEffect(() => {
    if (authLoading || !user || !userProfile || hasStarted.current || isOnboardingOrPublicRoute) return;
    if (userProfile.onboardingCompleted !== true || userProfile.appTutorialEligible !== true ||
        (userProfile.appTutorialVersion ?? 0) !== 0) return;

    hasStarted.current = true;
    setIsActive(true);
  }, [authLoading, user, userProfile, isOnboardingOrPublicRoute]);

  const step = TUTORIAL_STEPS[stepIndex];

  useEffect(() => {
    if (isActive && pathname !== step.route) router.replace(step.route);
  }, [isActive, pathname, router, step.route]);

  const completeTutorial = useCallback(async () => {
    setIsActive(false);
    setDialogOpen(false);
    if (isReplay || !user?.uid || completionStarted.current) return;

    completionStarted.current = true;
    try {
      await updateUserProfile(user.uid, { appTutorialVersion: CURRENT_APP_TUTORIAL_VERSION });
    } catch (error) {
      console.error('Failed to save appTutorialVersion completion:', error);
      completionStarted.current = false;
      toast({
        variant: 'destructive',
        title: language === 'de' ? 'Fehler' : 'Error',
        description: language === 'de'
          ? 'Der Tourfortschritt konnte nicht gespeichert werden.'
          : 'Tour progress could not be saved.',
      });
    }
  }, [isReplay, user, language, toast]);

  const nextStep = useCallback(() => {
    if (stepIndex === TUTORIAL_STEPS.length - 1) {
      void completeTutorial();
    } else {
      setStepIndex(stepIndex + 1);
    }
  }, [stepIndex, completeTutorial]);

  const prevStep = () => setStepIndex(Math.max(0, stepIndex - 1));

  const onDialogChange = useCallback((action: TutorialAction, open: boolean) => {
    if (!isActive || action !== step.action) return;
    if (open) {
      setDialogOpen(true);
    } else if (dialogOpen) {
      setDialogOpen(false);
      nextStep();
    }
  }, [dialogOpen, isActive, nextStep, step.action]);

  return (
    <AppTutorialContext.Provider value={{
      isActive,
      stepIndex,
      dialogOpen,
      nextStep,
      prevStep,
      skipTutorial: completeTutorial,
      onDialogChange,
    }}>
      <Suspense fallback={null}>
        <SearchParamReplayListener onReplayDetected={handleReplayDetected} />
      </Suspense>
      {children}
    </AppTutorialContext.Provider>
  );
}

export function useAppTutorial() {
  const context = useContext(AppTutorialContext);
  if (!context) throw new Error('useAppTutorial must be used within an AppTutorialProvider');
  return context;
}

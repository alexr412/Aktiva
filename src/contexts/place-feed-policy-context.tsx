'use client';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/hooks/use-auth';
import { type PlaceFeedPolicy, isPlaceGloballyVisible, applyPlaceEditorialPolicy } from '@/lib/place-feed-policy';

type State = { uid: string | null; ready: boolean; policies: PlaceFeedPolicy[]; error: boolean };
const Context = createContext<State>({ uid: null, ready: false, policies: [], error: false });
export function PlaceFeedPolicyProvider({ children }: { children: React.ReactNode }) {
  const { user, userProfile } = useAuth();
  const uid = user?.uid || null;
  const eligible = userProfile?.onboardingCompleted === true;
  const [state, setState] = useState<State>({ uid: null, ready: false, policies: [], error: false });
  useEffect(() => {
    setState({ uid, ready: false, policies: [], error: false });
    if (!db || !uid || !eligible) return;
    return onSnapshot(collection(db, 'place_feed_policies'), { includeMetadataChanges: true }, snapshot => {
      setState({ uid, ready: !snapshot.metadata.fromCache, error: false, policies: snapshot.docs.map(doc => ({ ...doc.data(), placeId: doc.id } as PlaceFeedPolicy)) });
    }, () => setState({ uid, ready: false, policies: [], error: true }));
  }, [uid, eligible]);
  const value = useMemo(() => state.uid === uid ? state : { uid, ready: false, policies: [], error: false }, [state, uid]);
  return <Context.Provider value={value}>{value.error && <div role="alert" className="relative z-50 flex items-center justify-center gap-3 bg-card p-3 text-sm">Orte können gerade nicht geladen werden.<button className="underline" onClick={() => window.location.reload()}>Erneut versuchen</button></div>}{children}</Context.Provider>;
}

export function usePlaceFeedPolicy() {
  const state = useContext(Context);
  return {
    ...state,
    isVisible: (place: Parameters<typeof isPlaceGloballyVisible>[0]) => state.ready && isPlaceGloballyVisible(place, state.policies),
    applyEditorialPolicy: <T extends Parameters<typeof applyPlaceEditorialPolicy>[0]>(place: T) => applyPlaceEditorialPolicy(place, state.policies),
  };
}

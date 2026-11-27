'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { useAuth } from '@/hooks/use-auth';
import { db } from '@/lib/firebase/client';
import { doc, onSnapshot } from 'firebase/firestore';
import { joinActivity, cancelActivity, leaveActivity, removeParticipant, getPublicProfileClient } from '@/lib/firebase/firestore';
import type { Activity, Place } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { ArrowLeft, Loader2, Users, Calendar, MapPin, Share2, Crown, Star, MessageSquare, CreditCard, Camera, Ban, AlertTriangle, Clock, Flame, Heart, ShieldCheck, UserCircle, HelpCircle, CheckCircle, ChevronDown, ChevronUp, UserPlus, UserMinus } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { de, enUS } from 'date-fns/locale';
import { useLanguage } from '@/hooks/use-language';
import { translateAppString } from '@/lib/tag-config';
import { UserBadge } from '@/components/common/UserBadge';
import { formatActivityLocationDisplay } from '@/lib/geo-utils';
import { TicketQR } from '@/components/ticket-qr';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn, formatLabel, formatFirstName, formatActivityDateRange, formatActivityTimeDisplay } from '@/lib/utils';
import Link from 'next/link';

interface ActivityDetailClientProps {
  activityId: string;
}

const isValidCoordinate = (lat: any, lng: any) => {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
};

export default function ActivityDetailClient({ activityId }: ActivityDetailClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const referralId = searchParams.get('ref');
  const { user, userProfile, loading: authLoading } = useAuth();
  const language = useLanguage();
  const { toast } = useToast();

  const [activity, setActivity] = useState<Activity | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [hostProfile, setHostProfile] = useState<any>(null);
  const [hostError, setHostError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isKicking, setIsKicking] = useState(false);
  const [participantToKick, setParticipantToKick] = useState<{ uid: string; displayName: string } | null>(null);
  const [hasRequested, setHasRequested] = useState(false);
  const [isTicketExpanded, setIsTicketExpanded] = useState(false);

  useEffect(() => {
    setIsTicketExpanded(false);
  }, [activityId]);

  const renderedParticipantIds = useMemo(() => {
    if (!activity) return [];

    const hostId =
      typeof activity.hostId === 'string' && activity.hostId.trim()
        ? activity.hostId.trim()
        : null;

    const participantIds = Array.isArray(activity.participantIds)
      ? activity.participantIds
          .filter((uid): uid is string => typeof uid === 'string')
          .map((uid) => uid.trim())
          .filter(Boolean)
      : [];

    const uniqueIds = Array.from(new Set(participantIds));

    if (!hostId) {
      return uniqueIds;
    }

    return [
      hostId,
      ...uniqueIds.filter((uid) => uid !== hostId),
    ];
  }, [activity?.hostId, activity?.participantIds]);

  // Authentication and onboarding guards
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push(`/login?redirect=/activities/${activityId}`);
      return;
    }
    if (userProfile && !userProfile.onboardingCompleted) {
      router.push('/onboarding');
      return;
    }
  }, [user, userProfile, authLoading, activityId, router]);

  useEffect(() => {
    if (!activityId || !db || authLoading || !user || !userProfile?.onboardingCompleted) return;

    let placeUnsubscribe: () => void;

    const unsubscribe = onSnapshot(doc(db!, 'activities', activityId), (docSnap) => {
      if (docSnap.exists()) {
        const data = { id: docSnap.id, ...docSnap.data() } as Activity;
        setActivity(data);
        
        // Listener für den zugehörigen Ort (für Opening Hours etc.)
        if (data.placeId && data.placeId !== 'custom') {
          if (!placeUnsubscribe) {
            placeUnsubscribe = onSnapshot(doc(db!, 'places', data.placeId), (pSnap) => {
              if (pSnap.exists()) {
                setPlace({ id: pSnap.id, ...pSnap.data() } as Place);
              }
            }, (err) => {
              console.error("Error subscribing to place:", err);
            });
          }
        }

        // Load host profile via secure Cloud Function wrapper
        if (data.hostId && !hostProfile && !hostError) {
          getPublicProfileClient(data.hostId).then((profile) => {
            if (profile) {
              setHostProfile(profile);
            }
          }).catch((err) => {
            console.error("Error fetching host profile:", err);
            setHostError(true);
          });
        }
      } else {
        setActivity(null);
      }
      setLoading(false);
    }, (err) => {
      console.error("Error subscribing to activity:", err);
      toast({
        variant: 'destructive',
        title: language === 'de' ? 'Fehler' : 'Error',
        description: language === 'de' ? 'Fehler beim Laden der Aktivität.' : 'Error loading activity.'
      });
      setLoading(false);
    });

    return () => {
      unsubscribe();
      if (placeUnsubscribe) placeUnsubscribe();
    };
  }, [activityId, language, toast, hostProfile, hostError, authLoading, user, userProfile?.onboardingCompleted]);

  const handleJoin = async () => {
    if (!user) {
      router.push(`/login?redirect=/activities/${activityId}`);
      return;
    }

    if (!activity) return;

    if (activity.isPaid) {
      router.push(`/checkout/${activity.id}?ref=${referralId || ''}`);
      return;
    }

    if (isJoining) return;
    setIsJoining(true);
    try {
      const status = await joinActivity(activity.id!, user, null, referralId, activity.joinMode);
      if (status === 'joined') {
        toast({ 
          title: language === 'de' ? "Willkommen!" : "Welcome!", 
          description: language === 'de' ? "Du bist der Aktivität beigetreten." : "You have joined the activity." 
        });
        router.push(`/chat/${activity.id}`);
      } else {
        setHasRequested(true);
        toast({ title: language === 'de' ? 'Anfrage gesendet!' : 'Request sent!', description: language === 'de' ? 'Der Host wird benachrichtigt.' : 'The host will be notified.' });
      }
    } catch (error: any) {
      toast({ variant: 'destructive', title: language === 'de' ? 'Fehler' : 'Error', description: error.message });
    } finally {
      setIsJoining(false);
    }
  };

  const handleCancel = async () => {
    if (!activity?.id || !user) return;
    if (isCancelling) return;
    setIsCancelling(true);
    try {
      await cancelActivity(activity.id, user.uid);
      toast({ 
        title: language === 'de' ? "Aktivität storniert" : "Activity cancelled", 
        description: language === 'de' ? "Alle Teilnehmer wurden über die Stornierung informiert." : "All participants have been notified of the cancellation." 
      });
    } catch (error: any) {
      toast({ variant: 'destructive', title: language === 'de' ? "Fehler" : "Error", description: error.message });
    } finally {
      setIsCancelling(false);
    }
  };

  const handleLeave = async () => {
    if (!activity?.id || !user) return;
    if (isLeaving) return;
    setIsLeaving(true);
    try {
      await leaveActivity(activity.id, user.uid);
      toast({ 
        title: language === 'de' ? "Aktivität verlassen" : "Left activity", 
        description: language === 'de' ? "Du hast dich erfolgreich abgemeldet." : "You have successfully signed out." 
      });
    } catch (error: any) {
      toast({ variant: 'destructive', title: language === 'de' ? "Fehler" : "Error", description: error.message });
    } finally {
      setIsLeaving(false);
    }
  };

  const handleKickParticipant = async (targetUid: string) => {
    if (!activity?.id || !targetUid) return;
    if (isKicking) return;
    setParticipantToKick(null);
    setIsKicking(true);
    try {
      await removeParticipant(activity.id, targetUid);
      toast({
        title: language === 'de' ? 'Teilnehmer entfernt' : 'Participant removed',
        description: language === 'de' ? 'Der Teilnehmer wurde aus der Aktivität und dem Chat entfernt.' : 'Participant was removed from activity and chat.'
      });
      setActivity((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          participantIds: prev.participantIds.filter((id) => id !== targetUid),
        };
      });
    } catch (error: any) {
      console.error('Kick participant failed:', error);
      toast({
        variant: 'destructive',
        title: language === 'de' ? 'Fehler' : 'Error',
        description: error.message || (language === 'de' ? 'Entfernen fehlgeschlagen.' : 'Removal failed.')
      });
    } finally {
      setIsKicking(false);
    }
  };

  const handleShare = async () => {
    if (!activity) return;
    const shareUrl = `${window.location.origin}/activities/${activity.id}?ref=${user?.uid || 'guest'}`;
    const shareTitle = language === 'de' 
      ? `Treffen: ${activity.isCustomActivity ? (activity.title || activity.placeName) : activity.placeName}`
      : `Meeting: ${activity.isCustomActivity ? (activity.title || activity.placeName) : activity.placeName}`;
    const shareText = language === 'de'
      ? `Komm vorbei zum Event in der Kategorie ${activity.category || 'Sonstiges'} bei ${activity.placeName}!`
      : `Join me for ${activity.category || 'this event'} at ${activity.placeName}!`;

    const shareData = {
      title: shareTitle,
      text: shareText,
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        console.error(err);
      }
    } else {
      navigator.clipboard.writeText(shareUrl);
      toast({ title: language === 'de' ? "Link kopiert!" : "Link copied!" });
    }
  };

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-50 dark:bg-neutral-950">
        <div className="relative w-12 h-12 animate-pulse">
          <Image src="/assets/logo-heart.png" alt="Activa" fill sizes="48px" className="object-contain" />
        </div>
      </div>
    );
  }

  if (!activity) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-neutral-950">
        <h1 className="text-xl font-bold mb-2">{language === 'de' ? 'Aktivität nicht gefunden' : 'Activity Not Found'}</h1>
        <p className="text-slate-500 mb-6">{language === 'de' ? 'Diese Aktivität existiert nicht mehr oder ist privat.' : 'This activity no longer exists or is private.'}</p>
        <Button onClick={() => router.push('/')} className="rounded-2xl h-12 px-8 font-black">{language === 'de' ? 'Zurück zum Feed' : 'Back to Feed'}</Button>
      </div>
    );
  }

  // Blocklist and Privacy checks (Client-side)
  const isHostBlacklisted = userProfile?.blacklist?.hard?.includes(activity.hostId) || 
                            userProfile?.blacklist?.soft?.includes(activity.hostId);
  const isHidden = userProfile?.hiddenEntityIds?.includes(activity.id || '');
  const isGlobalBlacklisted = activity.status === 'blacklisted';
  const isNotAccessible = isHostBlacklisted || isHidden || isGlobalBlacklisted;

  if (isNotAccessible) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-neutral-950">
        <h1 className="text-xl font-bold mb-2">{language === 'de' ? 'Aktivität nicht verfügbar' : 'Activity Not Available'}</h1>
        <p className="text-slate-500 mb-6">{language === 'de' ? 'Diese Aktivität ist nicht mehr verfügbar.' : 'This activity is no longer available.'}</p>
        <Button onClick={() => router.push('/')} className="rounded-2xl h-12 px-8 font-black">{language === 'de' ? 'Zurück zum Feed' : 'Back to Feed'}</Button>
      </div>
    );
  }

  const isParticipant = user ? activity.participantIds.includes(user.uid) : false;
  const isHost = user && activity.hostId === user.uid;
  const isFull = activity.maxParticipants ? activity.participantIds.length >= activity.maxParticipants : false;
  const checkInStatus = user ? activity.participantDetails?.[user.uid]?.checkInStatus : 'pending';
  const isCancelled = activity.status === 'cancelled';
  const isCompleted = activity.status === 'completed';
  const isActive = activity.status === 'active';
  
  const isTimeFlexible = !!activity.isTimeFlexible;
  const isDateFlexible = !!activity.isDateFlexible;
  const isFlexible = isTimeFlexible || isDateFlexible;

  const dateObj = activity.activityDate && typeof activity.activityDate.toDate === 'function'
    ? activity.activityDate.toDate()
    : null;
  const endDateObj = activity.activityEndDate && typeof activity.activityEndDate.toDate === 'function'
    ? activity.activityEndDate.toDate()
    : null;

  let isPast = false;
  if (activity.status === 'completed') {
    isPast = true;
  } else if (endDateObj) {
    isPast = endDateObj.getTime() < Date.now();
  } else if (isDateFlexible) {
    isPast = false;
  } else if (isTimeFlexible && dateObj) {
    const endOfDay = new Date(dateObj);
    endOfDay.setHours(23, 59, 59, 999);
    isPast = endOfDay.getTime() < Date.now();
  } else if (dateObj) {
    isPast = dateObj.getTime() < Date.now();
  }

  const isClosed = isCancelled || isCompleted || isPast;

  // Formatierung der Opening Hours
  const openingHours = place?.openingHours || activity.participantDetails?.[activity.hostId]?.isCreator ? 'Datenabfrage läuft...' : null;

  return (
    <div className="flex flex-col h-full w-full bg-slate-50 dark:bg-neutral-950 overflow-y-auto">
      <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center justify-between px-4 bg-white/80 dark:bg-neutral-900/80 border-b border-slate-100 dark:border-neutral-800 backdrop-blur-md">
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={() => router.back()} 
          className="rounded-full"
          aria-label={language === 'de' ? 'Zurück' : 'Back'}
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex-1 text-center font-bold text-slate-800 dark:text-neutral-100 truncate px-4">
          {activity.title || activity.placeName || (language === 'de' ? 'Aktivität' : 'Activity')}
        </div>
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={handleShare} 
          className="rounded-full"
          aria-label={language === 'de' ? 'Teilen' : 'Share'}
        >
          <Share2 className="h-5 w-5" />
        </Button>
      </header>

      <main className="flex-1 p-4 sm:p-8 max-w-2xl mx-auto w-full space-y-4 pb-28 sm:pb-32">
        {/* Status Indicator */}
        {isCancelled && (
          <div className="bg-red-50 border-2 border-red-100 p-6 rounded-[2rem] flex flex-col items-center text-center gap-2 animate-in slide-in-from-top-4 duration-500">
            <Ban className="h-10 w-10 text-red-500" />
            <div>
              <h3 className="text-lg font-black text-red-900 uppercase">{language === 'de' ? 'Aktivität Storniert' : 'Activity Cancelled'}</h3>
              <p className="text-sm font-medium text-red-700/70">{language === 'de' ? 'Dieses Event findet nicht statt. Falls du ein Ticket gekauft hast, wird der Betrag automatisch rückerstattet.' : 'This event will not take place. If you bought a ticket, the amount will be automatically refunded.'}</p>
            </div>
          </div>
        )}


        {/* Featured Hero Card */}
        <div className={cn(
          "rounded-[2rem] p-6 relative overflow-hidden transition-all duration-1000 border border-slate-100 dark:border-neutral-800 shadow-xl shadow-slate-200/50 dark:shadow-none bg-white dark:bg-neutral-900 text-slate-900 dark:text-white",
          isCancelled ? "opacity-40 grayscale blur-[1px]" : "",
          activity.isBoosted && !isCancelled ? "ring-4 ring-orange-500/10 shadow-orange-500/20 bg-orange-50/10 dark:bg-orange-950/20" : ""
        )}>
          <div className="relative z-10">
            <div className="flex justify-between items-start mb-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-neutral-500">
                {language === 'de' ? 'Aktivität Details' : 'Activity Details'}
              </span>
              {activity.isBoosted && (
                <div className="bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-1 rounded-full flex items-center gap-1 shadow-md">
                  <Flame className="w-3 h-3 text-white animate-pulse"/>
                  <span className="text-[9px] font-black uppercase text-white">Highlight</span>
                </div>
              )}
            </div>
            
            <h1 className="text-2xl font-black mb-2 leading-tight text-slate-900 dark:text-white">
              {activity.title || activity.placeName || (language === 'de' ? 'Treffen' : 'Meetup')}
            </h1>
            
            {activity.title && activity.placeName && (
              <div className="text-slate-700 dark:text-neutral-300 font-bold mb-1 flex items-center gap-1.5 text-sm">
                <MapPin className="h-4 w-4 text-primary shrink-0" /> 
                <span>{activity.placeName}</span>
              </div>
            )}
            
            {activity.placeAddress && (
              <div className="text-slate-450 dark:text-neutral-400 font-bold mb-4 flex items-center gap-1.5 text-xs">
                {!(activity.title && activity.placeName) && <MapPin className="h-4 w-4 text-primary shrink-0" />}
                <span className={cn(activity.title && activity.placeName && "pl-5.5")}>{formatActivityLocationDisplay(activity)}</span>
              </div>
            )}

            {activity.description && (
              <div className="bg-primary/5 dark:bg-primary/10 rounded-xl p-3 mb-4 border-l-2 border-primary/30">
                <p className="text-xs text-slate-600 dark:text-neutral-300 font-medium italic leading-relaxed">"{activity.description}"</p>
              </div>
            )}
            
            <div className="flex items-center gap-3">
              <div className="bg-slate-50 dark:bg-neutral-800/80 rounded-xl p-2.5 flex-1 flex items-center gap-2 border border-slate-100 dark:border-neutral-700/50">
                <Calendar className="h-4 w-4 text-primary shrink-0" />
                <div>
                  <p className="text-[8px] font-bold uppercase text-slate-400 dark:text-neutral-400 leading-none mb-0.5">{language === 'de' ? 'Datum' : 'Date'}</p>
                  <p className="text-xs font-black text-slate-800 dark:text-white leading-none">{formatActivityDateRange(activity.activityDate, activity.activityEndDate, language)}</p>
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-neutral-800/80 rounded-xl p-2.5 flex-1 flex items-center gap-2 border border-slate-100 dark:border-neutral-700/50">
                <Clock className="h-4 w-4 text-primary shrink-0" />
                <div>
                  <p className="text-[8px] font-bold uppercase text-slate-400 dark:text-neutral-400 leading-none mb-0.5">{language === 'de' ? 'Zeit' : 'Time'}</p>
                  <p className="text-xs font-black text-slate-800 dark:text-white leading-none">{formatActivityTimeDisplay(activity.activityDate, activity.isTimeFlexible, language)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Opening Hours Info Section */}
        {place?.openingHours && (
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden animate-in fade-in zoom-in-95 duration-500">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2 text-slate-400 dark:text-neutral-400">
                <Clock className="h-4 w-4" />
                <CardTitle className="text-base font-black text-slate-850 dark:text-neutral-200">{language === 'de' ? 'Betriebszeiten des Ortes' : 'Opening Hours of the Place'}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="bg-slate-50 dark:bg-neutral-800/80 rounded-2xl p-4 border border-slate-100/50 dark:border-neutral-700/50">
                <p className="text-sm font-bold text-slate-700 dark:text-neutral-200 leading-relaxed">
                  {place.openingHours.split(';').map((segment, idx) => (
                    <span key={idx} className="block">{segment.trim()}</span>
                  ))}
                </p>
                <p className="text-[9px] font-medium text-slate-400 dark:text-neutral-400 mt-3 uppercase tracking-tighter italic">
                  {language === 'de' ? '* Angaben ohne Gewähr. Daten stammen von OpenStreetMap via Geoapify.' : '* Information subject to change. Data from OpenStreetMap via Geoapify.'}
                </p>
              </div>
            </CardContent>
          </Card>
        )}


        {/* Participants & Stats */}
        <div className="grid grid-cols-2 gap-3">
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-3xl bg-white dark:bg-neutral-900 p-4 flex flex-col items-center justify-center text-center">
            <div className="flex items-center gap-2 mb-1">
              <Users className="h-4 w-4 text-primary" />
              <p className="text-xl font-black text-slate-900 dark:text-white leading-none">{renderedParticipantIds.length} / {activity.maxParticipants || '∞'}</p>
            </div>
            <p className="text-[9px] font-bold text-slate-400 dark:text-neutral-400 uppercase">{language === 'de' ? 'Teilnehmer' : 'Participants'}</p>
          </Card>
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-3xl bg-white dark:bg-neutral-900 p-4 flex flex-col items-center justify-center text-center">
            <div className="flex items-center gap-2 mb-1">
              <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
              <p className="text-xl font-black text-slate-900 dark:text-white leading-none">{hostProfile?.averageRating?.toFixed(1) || '0.0'}</p>
            </div>
            <p className="text-[9px] font-bold text-slate-400 dark:text-neutral-400 uppercase">{language === 'de' ? `Host Bewertung (${hostProfile?.ratingCount || 0})` : `Host Rating (${hostProfile?.ratingCount || 0})`}</p>
          </Card>
        </div>

        {/* Participants List Section */}
        <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2 text-slate-400 dark:text-neutral-400">
              <Users className="h-4 w-4" />
              <CardTitle className="text-base font-black text-slate-850 dark:text-neutral-200">
                {translateAppString('activity.participants_list', language, renderedParticipantIds.length)}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-2">
            <ul className="space-y-3">
              {renderedParticipantIds.map((uid) => {
                const details = activity.participantDetails?.[uid];
                const isSelf = user?.uid === uid;
                const rawRating = isSelf ? (userProfile?.averageRating ?? details?.averageRating) : details?.averageRating;
                const rawCount = isSelf ? (userProfile?.ratingCount ?? details?.ratingCount) : details?.ratingCount;
                const ratingVal = rawRating && rawRating > 0 ? rawRating : 5.0;
                const countVal = rawCount || 0;

                const participantUsername = details?.username || (uid === activity.hostId ? activity.hostUsername : null) || null;
                const displayName = participantUsername ? `@${participantUsername.replace(/^@/, '')}` : (language === 'de' ? 'Activa-Nutzer' : 'Activa user');
                const photoURL = details?.photoURL || (uid === activity.hostId ? activity.hostPhotoURL : null);
                const isHostUser = uid === activity.hostId;
                
                    const canKick = activity.hostId === user?.uid && uid !== activity.hostId && user?.uid !== uid;

                    return (
                      <li key={uid} className="flex items-center justify-between py-1.5 border-b border-slate-50 dark:border-neutral-800 last:border-none">
                        <div className="flex items-center gap-2.5">
                          <Avatar 
                            className="h-8 w-8 border border-slate-100 dark:border-neutral-700"
                            isPremium={details?.isPremium}
                            isCreator={details?.isCreator}
                            isSupporter={details?.isSupporter}
                          >
                            <AvatarImage src={photoURL || undefined} />
                            <AvatarFallback className="bg-primary/10 text-primary font-black text-xs">
                              {displayName.charAt(0)}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="text-xs font-bold text-slate-850 dark:text-neutral-200">
                                {formatFirstName(displayName, 'User')}
                              </span>
                              <UserBadge isPremium={details?.isPremium} size="sm" />
                              {isHostUser && (
                                <Badge variant="secondary" className="px-1.5 py-0 text-[8px] font-black uppercase bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border-none leading-none">
                                  Host
                                </Badge>
                              )}
                              {isSelf && (
                                <span className="text-[10px] font-bold text-slate-400 dark:text-neutral-500 uppercase tracking-tighter">
                                  {language === 'de' ? '(Du)' : '(You)'}
                                </span>
                              )}
                              <div className="flex items-center gap-0.5 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded-full border border-amber-200/50 dark:border-amber-900/40 shrink-0">
                                <Star className="h-2.5 w-2.5 text-amber-500 fill-amber-500" />
                                <span className="font-black text-amber-700 dark:text-amber-400 text-[10px]">
                                  {ratingVal.toFixed(1)}
                                </span>
                                <span className="text-[9px] font-bold text-amber-600/70 dark:text-amber-500/70">
                                  ({countVal})
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {user?.uid !== uid && (
                            <Button asChild variant="ghost" size="sm" className="h-7 rounded-lg text-[10px] font-bold text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white">
                              <Link href={`/users/${uid}`}>
                                {language === 'de' ? 'Profil' : 'Profile'}
                              </Link>
                            </Button>
                          )}
                          {canKick && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isKicking}
                              onClick={(e) => {
                                (e.currentTarget as HTMLElement)?.blur();
                                setParticipantToKick({ uid, displayName });
                              }}
                              className="h-7 rounded-lg text-[10px] font-bold text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            >
                              <UserMinus className="h-3 w-3 mr-1" />
                              {language === 'de' ? 'Entfernen' : 'Remove'}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
              
              {/* Visual placeholders for open participant spots */}
              {(() => {
                const max = typeof activity.maxParticipants === 'number' && !isNaN(activity.maxParticipants)
                  ? activity.maxParticipants
                  : 0;
                
                if (max <= 0) return null;

                const remainingSpots = max - renderedParticipantIds.length;
                if (remainingSpots <= 0) return null;

                const rowsToShow = Math.min(3, remainingSpots);
                const hasRemainder = remainingSpots > 3;
                
                const rows = [];
                for (let i = 0; i < rowsToShow; i++) {
                  rows.push(
                    <li key={`open-spot-${i}`} className="flex items-center justify-between py-1.5 border-b border-slate-50 dark:border-neutral-800 last:border-none">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-full border border-dashed border-slate-200 dark:border-neutral-700 bg-slate-50/50 dark:bg-neutral-800/50 flex items-center justify-center shrink-0">
                          <UserPlus className="h-3.5 w-3.5 text-slate-400 dark:text-neutral-500" />
                        </div>
                        <span className="text-xs font-bold text-slate-450 dark:text-neutral-400">
                          {translateAppString('ticket.spot_open', language)}
                        </span>
                      </div>
                    </li>
                  );
                }

                if (hasRemainder) {
                  rows.push(
                    <li key="open-spot-remainder" className="flex items-center py-1.5 border-b border-slate-50 dark:border-neutral-800 last:border-none">
                      <span className="text-[11px] font-black text-slate-400 dark:text-neutral-500 pl-10.5">
                        {translateAppString('ticket.spots_remaining_summary', language, remainingSpots - 3)}
                      </span>
                    </li>
                  );
                }

                return rows;
              })()}
            </ul>
          </CardContent>
        </Card>

        {/* Map & Navigation Section */}
        {isValidCoordinate(activity.lat, activity.lon) && (
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2 text-slate-400 dark:text-neutral-400">
                <MapPin className="h-4 w-4" />
                <CardTitle className="text-base font-black text-slate-850 dark:text-neutral-200">
                  {language === 'de' ? 'Karten-Pin & Navigation' : 'Map Pin & Navigation'}
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-5 pt-2">
              <div className="bg-slate-50 dark:bg-neutral-800/80 rounded-2xl p-4 border border-slate-100 dark:border-neutral-700/50 flex flex-col gap-3">
                <div className="text-xs font-bold text-slate-800 dark:text-neutral-200">
                  {activity.placeName}
                </div>
                {activity.placeAddress && (
                  <div className="text-xs text-slate-500 dark:text-neutral-400">
                    {formatActivityLocationDisplay(activity)}
                  </div>
                )}
                <Button 
                  asChild
                  variant="outline" 
                  className="w-full rounded-xl font-bold h-10 text-xs border-primary/20 hover:bg-primary/5 text-primary gap-1.5"
                >
                  <a 
                    href={`https://www.google.com/maps/search/?api=1&query=${activity.lat},${activity.lon}`} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    aria-label={language === 'de' ? 'Ort auf Google Maps anzeigen' : 'Show location on Google Maps'}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {language === 'de' ? 'In Google Maps öffnen' : 'Open in Google Maps'}
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Join Criteria / Kriterien */}
        {activity.requirements && (
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2 text-slate-400 dark:text-neutral-400">
                <ShieldCheck className="h-4 w-4" />
                <CardTitle className="text-base font-black text-slate-800 dark:text-neutral-200">
                  {language === 'de' ? 'Kriterien zum Beitreten' : 'Join Criteria'}
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-5 pt-2">
              <div className="bg-slate-50 dark:bg-neutral-800/80 rounded-2xl p-4 border border-slate-100 dark:border-neutral-700/50 space-y-3">
                {/* Join Mode */}
                <div className="flex items-start gap-3">
                  <HelpCircle className="h-4 w-4 mt-0.5 text-slate-400 dark:text-neutral-500 shrink-0" />
                  <div>
                    <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                      {language === 'de' ? 'Beitrittsmethode' : 'Join Method'}
                    </span>
                    <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                      {activity.joinMode === 'request'
                        ? (language === 'de' ? 'Anfrage erforderlich' : 'Request required')
                        : (language === 'de' ? 'Direkter Beitritt' : 'Direct join')}
                    </span>
                  </div>
                </div>

                {/* Rating Requirement */}
                {activity.requirements.minimumRating !== undefined && (
                  <div className="flex items-start gap-3">
                    <Star className="h-4 w-4 mt-0.5 text-amber-500 fill-amber-500 shrink-0" />
                    <div>
                      <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                        {language === 'de' ? 'Mindestbewertung' : 'Minimum Rating'}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                        {activity.requirements.minimumRating.toFixed(1)} {language === 'de' ? 'Sterne' : 'Stars'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Age Requirement */}
                {(activity.requirements.ageRange?.min !== undefined || activity.requirements.ageRange?.max !== undefined) && (
                  <div className="flex items-start gap-3">
                    <Users className="h-4 w-4 mt-0.5 text-blue-500 shrink-0" />
                    <div>
                      <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                        {language === 'de' ? 'Altersbereich' : 'Age Range'}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                        {activity.requirements.ageRange.min !== undefined && activity.requirements.ageRange.max !== undefined
                          ? `${activity.requirements.ageRange.min} - ${activity.requirements.ageRange.max} ${language === 'de' ? 'Jahre' : 'years'}`
                          : activity.requirements.ageRange.min !== undefined
                          ? `ab ${activity.requirements.ageRange.min} ${language === 'de' ? 'Jahren' : 'years'}`
                          : `bis ${activity.requirements.ageRange.max} ${language === 'de' ? 'Jahren' : 'years'}`}
                      </span>
                    </div>
                  </div>
                )}

                {/* Gender Requirement */}
                {activity.requirements.gender && activity.requirements.gender.length > 0 && (
                  <div className="flex items-start gap-3">
                    <UserCircle className="h-4 w-4 mt-0.5 text-purple-500 shrink-0" />
                    <div>
                      <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                        {language === 'de' ? 'Zugelassene Geschlechter' : 'Allowed Genders'}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                        {activity.requirements.gender.map(g => {
                          const labels: Record<string, string> = {
                            male: language === 'de' ? 'Männer' : 'Men',
                            female: language === 'de' ? 'Frauen' : 'Women',
                            diverse: language === 'de' ? 'Diverse' : 'Diverse',
                            other: language === 'de' ? 'Diverse' : 'Other'
                          };
                          return labels[g] || g;
                        }).join(', ')}
                      </span>
                    </div>
                  </div>
                )}

                {/* Profile Picture Requirement */}
                {activity.requirements.requireProfilePicture && (
                  <div className="flex items-start gap-3">
                    <CheckCircle className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" />
                    <div>
                      <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                        {language === 'de' ? 'Profilbild' : 'Profile Picture'}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                        {language === 'de' ? 'Profilbild ist erforderlich' : 'Profile picture is required'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Verification Requirement */}
                {activity.requirements.requireVerification && (
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                    <div>
                      <span className="text-[10px] font-black text-slate-400 dark:text-neutral-400 uppercase tracking-wider block">
                        {language === 'de' ? 'Verifizierung' : 'Verification'}
                      </span>
                      <span className="text-xs font-black text-slate-800 dark:text-neutral-200">
                        {language === 'de' ? 'Verifiziertes Profil (KYC) ist erforderlich' : 'Verified profile (KYC) is required'}
                      </span>
                    </div>
                  </div>
                )}

                {/* No requirements fallback */}
                {!activity.requirements.minimumRating &&
                  !activity.requirements.ageRange?.min &&
                  !activity.requirements.ageRange?.max &&
                  (!activity.requirements.gender || activity.requirements.gender.length === 0) &&
                  !activity.requirements.requireProfilePicture &&
                  !activity.requirements.requireVerification && (
                    <div className="flex items-center gap-3 text-slate-400 dark:text-neutral-400 py-1">
                      <ShieldCheck className="h-4 w-4 text-slate-400 dark:text-neutral-400 shrink-0" />
                      <span className="text-xs font-black">
                        {language === 'de' ? 'Keine Einschränkungen zum Beitreten' : 'No requirements to join'}
                      </span>
                    </div>
                  )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Participant Ticket Section */}
        {isParticipant && !isCancelled && (
          <Card className="border border-slate-100 dark:border-neutral-800 shadow-sm rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden p-6 relative">
            <CardHeader className="pb-0 p-0 pr-12 text-left sm:text-center sm:pr-0">
              <CardTitle className="text-xl text-slate-900 dark:text-white">{language === 'de' ? 'Dein Ticket' : 'Your Ticket'}</CardTitle>
              <CardDescription className="font-medium text-xs mt-1 text-slate-500 dark:text-neutral-400">{language === 'de' ? 'Zeige diesen Code beim Einlass vor.' : 'Show this code at the entrance.'}</CardDescription>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsTicketExpanded(!isTicketExpanded)}
                className="absolute top-4 right-4 h-11 w-11 rounded-full text-slate-400 dark:text-neutral-400 hover:text-slate-650 hover:bg-slate-50 dark:hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-500 focus:outline-none transition-[background-color,color,border-color] duration-200 flex items-center justify-center shrink-0 border border-slate-100 dark:border-neutral-700"
                aria-expanded={isTicketExpanded}
                aria-controls="activity-ticket-qr-content"
                aria-label={translateAppString(isTicketExpanded ? 'ticket.hide' : 'ticket.show', language)}
              >
                {isTicketExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
              </Button>
            </CardHeader>
            <CardContent 
              id="activity-ticket-qr-content"
              aria-hidden={!isTicketExpanded}
              className={cn(
                "transition-[max-height,opacity,margin] duration-300 ease-in-out p-0 flex flex-col items-center",
                isTicketExpanded ? "mt-4 opacity-100 max-h-[1000px]" : "max-h-0 opacity-0 overflow-hidden pointer-events-none"
              )}
            >
              <div className={cn("transition-opacity duration-500 max-w-[180px] w-full mx-auto", checkInStatus === 'scanned' && "opacity-20 grayscale")}>
                <TicketQR activityId={activityId} userId={user!.uid} />
              </div>
              
              {checkInStatus === 'scanned' && (
                <div className="mt-3 flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full border border-emerald-100 dark:border-emerald-800 animate-in fade-in zoom-in-95">
                  <Star className="h-3.5 w-3.5 fill-emerald-600 dark:fill-emerald-400" />
                  <span className="text-[10px] font-black uppercase tracking-widest">{language === 'de' ? 'Eingetreten & Verifiziert' : 'Entered & Verified'}</span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Host Control Section */}
        {isHost && isActive && (
          <Card className="border border-primary/20 dark:border-neutral-800 shadow-sm shadow-primary/5 rounded-[2rem] bg-white dark:bg-neutral-900 overflow-hidden">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[9px] font-black uppercase tracking-widest text-primary leading-tight">Host Panel</span>
                  <p className="font-bold text-sm leading-tight text-slate-900 dark:text-white">Ticketing & Einlass</p>
                </div>
                <Button asChild size="sm" className="rounded-xl font-black bg-primary hover:bg-primary/90 text-white gap-1.5 h-8">
                  <Link href={`/activities/${activity.id}/scanner`}>
                    <Camera className="h-3.5 w-3.5" />
                    {language === 'de' ? 'Scanner' : 'Scanner'}
                  </Link>
                </Button>
              </div>
              
              <div className="pt-3 border-t border-slate-100 dark:border-neutral-800">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="w-full justify-start text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg font-bold gap-1.5 h-8">
                      <Ban className="h-3.5 w-3.5" />
                      {language === 'de' ? 'Aktivität stornieren' : 'Cancel activity'}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="rounded-[2.5rem] border-none shadow-2xl">
                    <AlertDialogHeader>
                      <div className="mx-auto bg-red-100 p-3 rounded-full w-fit mb-3">
                        <AlertTriangle className="h-8 w-8 text-red-600" />
                      </div>
                      <AlertDialogTitle className="text-xl font-black text-center">{language === 'de' ? 'Unwiderruflich stornieren?' : 'Cancel irrevocably?'}</AlertDialogTitle>
                      <AlertDialogDescription className="text-center text-sm font-medium">
                        {language === 'de' ? 'Dies kann nicht rückgängig gemacht werden.' : 'This cannot be undone.'} {activity.isPaid && (language === 'de' ? "Alle bezahlten Tickets werden automatisch zur Rückerstattung vorgemerkt und dein Treuhand-Guthaben wird entsprechend reduziert." : "All paid tickets will be automatically marked for refund and your escrow balance will be reduced accordingly.")}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="flex flex-col gap-2 sm:gap-0 mt-4">
                      <AlertDialogCancel className="rounded-xl font-bold h-10">{language === 'de' ? 'Abbrechen' : 'Cancel'}</AlertDialogCancel>
                      <AlertDialogAction onClick={handleCancel} disabled={isCancelling} className="rounded-xl font-black h-10 bg-red-500 hover:bg-red-600 shadow-md shadow-red-500/20 dark:shadow-none">
                        {isCancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : (language === 'de' ? "Ja, Stornieren" : "Yes, Cancel")}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Action Button */}
        {!isCancelled && (
          <div className="fixed bottom-0 left-0 right-0 p-4 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-t border-slate-100 dark:border-neutral-800 z-nav elevation-mid">
            <div className="max-w-md mx-auto">
              {isParticipant ? (
                <div className="flex gap-2 w-full">
                  <Button 
                    onClick={() => router.push(`/chat/${activity.id}`)} 
                    className="flex-1 h-14 rounded-2xl font-black text-lg bg-primary hover:bg-primary/90 shadow-xl shadow-primary/20"
                  >
                    <MessageSquare className="mr-2 h-5 w-5" />
                    {language === 'de' ? 'Zum Gruppenchat' : 'To Group Chat'}
                  </Button>
                  {!isHost && !isClosed && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button 
                          variant="outline" 
                          className="h-14 px-4 rounded-2xl font-bold border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600 hover:border-red-300"
                          title={language === 'de' ? 'Aktivität verlassen' : 'Leave activity'}
                        >
                          <Ban className="h-5 w-5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="rounded-[2.5rem] border-none shadow-2xl">
                        <AlertDialogHeader>
                          <AlertDialogTitle className="text-xl font-black text-center">
                            {language === 'de' ? 'Aktivität verlassen?' : 'Leave activity?'}
                          </AlertDialogTitle>
                          <AlertDialogDescription className="text-center text-sm font-medium">
                            {language === 'de' 
                              ? 'Möchtest du dich wirklich von dieser Aktivität abmelden?' 
                              : 'Do you really want to sign out from this activity?'}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="flex flex-col gap-2 sm:gap-0 mt-4">
                          <AlertDialogCancel className="rounded-xl font-bold h-10">
                            {language === 'de' ? 'Abbrechen' : 'Cancel'}
                          </AlertDialogCancel>
                          <AlertDialogAction 
                            onClick={handleLeave} 
                            disabled={isLeaving} 
                            className="rounded-xl font-black h-10 bg-red-500 hover:bg-red-600 shadow-md shadow-red-500/20 dark:shadow-none"
                          >
                            {isLeaving ? <Loader2 className="h-4 w-4 animate-spin" /> : (language === 'de' ? 'Ja, verlassen' : 'Yes, leave')}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              ) : (
                <Button 
                  onClick={handleJoin} 
                  disabled={isJoining || isFull || isClosed || hasRequested}
                  className={cn(
                    "w-full h-14 rounded-2xl font-black text-lg transition-all shadow-xl",
                    activity.isPaid 
                      ? "bg-slate-900 hover:bg-black text-white shadow-slate-200 dark:shadow-none" 
                      : "bg-primary hover:bg-primary/90 text-white shadow-primary/20"
                  )}
                >
                  {isJoining ? <Loader2 className="h-5 w-5 animate-spin" /> : (
                    <>
                      {activity.isPaid ? <CreditCard className="mr-2 h-5 w-5" /> : <Users className="mr-2 h-5 w-5" />}
                      {isFull 
                        ? (language === 'de' ? 'Aktivität ist voll' : 'Activity is full') 
                        : isClosed
                        ? (language === 'de' ? 'Aktivität beendet' : 'Activity ended')
                        : hasRequested
                        ? (language === 'de' ? 'Anfrage gesendet' : 'Request Sent')
                        : (activity.isPaid 
                            ? (language === 'de' ? `Beitreten (€${activity.price?.toFixed(2)})` : `Join (€${activity.price?.toFixed(2)})`) 
                            : (activity.joinMode === 'direct'
                                ? (language === 'de' ? 'Jetzt beitreten' : 'Join now')
                                : (language === 'de' ? 'Anfrage' : 'Request')
                              )
                          )}
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Confirmation Dialog for Kicking a Participant */}
      <AlertDialog open={!!participantToKick} onOpenChange={(open) => !open && setParticipantToKick(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {language === 'de' ? 'Teilnehmer entfernen?' : 'Remove participant?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {language === 'de'
                ? `Möchtest du ${participantToKick?.displayName || 'diesen Teilnehmer'} wirklich aus der Aktivität und dem zugehörigen Gruppenchat entfernen? Der Nutzer kann danach nicht mehr beitreten.`
                : `Are you sure you want to remove ${participantToKick?.displayName || 'this participant'} from the activity and associated chat? The user will not be able to rejoin.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">
              {language === 'de' ? 'Abbrechen' : 'Cancel'}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => participantToKick && handleKickParticipant(participantToKick.uid)}
              className="bg-rose-500 hover:bg-rose-600 text-white rounded-xl"
            >
              {language === 'de' ? 'Teilnehmer entfernen' : 'Remove participant'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { isToday } from 'date-fns';
import { Copy, Check, ExternalLink, Share2, LogOut, Users, Calendar, X, UserMinus, MapPin, Shield, ChevronRight, CheckCircle2, Loader2, Star, SlidersHorizontal, BarChart3 } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { useToast } from '@/hooks/use-toast';
import { formatDistance, formatActivityLocationDisplay } from '@/lib/geo-utils';
import { cn, formatFirstName, formatActivityDateRange, formatActivityTimeDisplay, toDateObject } from '@/lib/utils';
import { formatActivityInvitation } from '@/lib/activity-invitation';
import { leaveActivity, removeParticipant, completeActivity, voteToCompleteActivity, getPublicProfileClient } from '@/lib/firebase/firestore';
import type { Chat, Activity, Place } from '@/lib/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { UserBadge } from '@/components/common/UserBadge';
import { ChatRoomAvatar } from './chat-room-avatar';
import { MemberFriendActionButton } from './member-friend-action-button';
import { hasRoomActivityEnded } from './room-activity-state';
import { getRoomMembers, getRoomInfoActions, getRoomJoinCriteria } from './room-info-model';

interface RoomInfoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: Chat | null;
  activity: Activity | null;
  place: Place | null;
  currentUserId?: string;
  onViewPlace?: () => void;
  onBeforeLeave?: () => void;
  onLeaveError?: () => void;
}

export function RoomInfoDialog({ open, onOpenChange, chat, activity, place, currentUserId, onBeforeLeave, onLeaveError }: RoomInfoDialogProps) {
  const { userProfile } = useAuth();
  const language = useLanguage();
  const de = language === 'de';
  const router = useRouter();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [isActing, setIsActing] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [isKicking, setIsKicking] = useState(false);
  const [participantToKick, setParticipantToKick] = useState<{ uid: string; displayName: string } | null>(null);
  const [memberRatings, setMemberRatings] = useState<Record<string, { averageRating?: number; ratingCount?: number }>>({});
  const members = useMemo(() => chat ? getRoomMembers(chat, activity, userProfile) : [], [chat, activity, userProfile]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const missing = members.filter(([uid, profile]) => uid !== currentUserId && (profile.averageRating === undefined || profile.ratingCount === undefined) && !(uid in memberRatings));
    if (!missing.length) return;
    void Promise.all(missing.map(async ([uid]) => {
      try {
        // The authenticated public-profile API includes ratings and respects profile blocks.
        const profile = await getPublicProfileClient(uid);
        return [uid, { averageRating: profile?.averageRating, ratingCount: profile?.ratingCount }] as const;
      } catch {
        return [uid, {}] as const;
      }
    })).then(values => {
      if (!cancelled) setMemberRatings(previous => ({ ...previous, ...Object.fromEntries(values) }));
    }).catch(() => { /* Missing public ratings are shown as unavailable, never as five stars. */ });
    return () => { cancelled = true; };
  }, [open, members, currentUserId, memberRatings]);

  useEffect(() => { setExpanded(false); setCopied(false); }, [chat?.id]);

  if (!chat || !currentUserId) return null;
  const actions = getRoomInfoActions(chat, activity, currentUserId);
  const hostId = activity?.hostId || chat.hostId;
  const criteria = getRoomJoinCriteria(activity, language);
  const title = activity?.title || chat.placeName || activity?.placeName || (de ? 'Treffen' : 'Meetup');
  const address = place?.address || activity?.placeAddress || (activity ? formatActivityLocationDisplay(activity) : '') || chat.placeName || '';
  const placeName = place?.name || activity?.placeName || chat.placeName || '';
  const dateRange = activity && formatActivityDateRange(activity.activityDate, activity.activityEndDate, language);
  const date = dateRange ? `${dateRange} (${formatActivityTimeDisplay(activity?.activityDate, activity?.isTimeFlexible, language)})` : '';
  const started = toDateObject(activity?.activityDate);
  const status = activity?.status === 'completed' ? (de ? 'Abgeschlossen' : 'Completed')
    : activity?.status === 'cancelled' || activity?.status === 'blacklisted' ? (de ? 'Abgesagt' : 'Cancelled')
    : hasRoomActivityEnded(activity) ? (de ? 'Vergangen' : 'Past')
    : started && isToday(started) ? (de ? 'Heute' : 'Today') : (de ? 'Geplant' : 'Planned');
  const visibleMembers = expanded ? members : members.slice(0, 5);
  const primaryButton = 'h-11 w-full rounded-xl bg-[#2d6b50] text-white shadow-none hover:bg-[#24583f] dark:bg-[#246b54] dark:hover:bg-[#2e7d63]';
  const secondaryButton = 'h-11 rounded-xl border-slate-200 bg-transparent text-slate-600 shadow-none hover:bg-slate-50 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5';

  const handleCopyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      toast({ title: de ? 'Adresse kopiert' : 'Address copied' });
    } catch { toast({ variant: 'destructive', title: de ? 'Kopieren nicht möglich' : 'Could not copy address' }); }
  };
  const handleMaps = () => {
    const query = [placeName, address].filter(Boolean).join(', ');
    if (!query) return;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    window.open(ios ? `https://maps.apple.com/?q=${encodeURIComponent(query)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, '_blank', 'noopener,noreferrer');
  };
  const handleShare = async () => {
    if (!activity?.id || !actions.canInvite) return;
    const ref = userProfile?.referralCode;
    const url = `${window.location.origin}/activities/${activity.id}/invite${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;
    try {
      if (navigator.share) await navigator.share({ title, text: formatActivityInvitation(activity, title, actions.spotsLeft ?? 0, language), url });
      else { await navigator.clipboard.writeText(url); toast({ title: de ? 'Einladungslink kopiert' : 'Invitation link copied' }); }
    } catch { /* Dismissing the native sharing dialog needs no error message. */ }
  };
  const handleLeave = () => {
    if (isActing) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setIsActing(true);
    onOpenChange(false);
    // Let Radix restore focus before the existing chat cleanup unmounts the page.
    setTimeout(async () => {
      try {
        onBeforeLeave?.();
        await leaveActivity(chat.id, currentUserId);
        toast({ title: de ? 'Treffen verlassen' : 'Meetup left' });
        router.replace('/chat');
      } catch (error: any) {
        onLeaveError?.();
        setIsActing(false);
        toast({ variant: 'destructive', title: de ? 'Fehler' : 'Error', description: error.message });
      }
    }, 500);
  };
  const handleComplete = async () => {
    if (!activity?.id || !actions.canComplete || isActing) return;
    setIsActing(true);
    try { await completeActivity(activity.id, currentUserId, !!activity.isPaid); toast({ title: de ? 'Treffen abgeschlossen' : 'Meetup completed' }); }
    catch (error: any) { toast({ variant: 'destructive', title: de ? 'Fehler' : 'Error', description: error.message }); }
    finally { setIsActing(false); }
  };
  const handleConfirm = async () => {
    if (!activity?.id || !actions.canConfirm || actions.hasConfirmed || isVoting) return;
    setIsVoting(true);
    try { await voteToCompleteActivity(activity.id, currentUserId); toast({ title: de ? 'Treffen bestätigt' : 'Meetup confirmed' }); }
    catch (error: any) { toast({ variant: 'destructive', title: de ? 'Fehler' : 'Error', description: error.message }); }
    finally { setIsVoting(false); }
  };
  const handleKick = async () => {
    if (!participantToKick || !actions.isHost || isKicking) return;
    const activityId = activity?.id || chat.activityId || chat.id;
    const target = participantToKick.uid;
    setParticipantToKick(null); setIsKicking(true);
    try { await removeParticipant(activityId, target); toast({ title: de ? 'Teilnehmer entfernt' : 'Participant removed' }); }
    catch (error: any) { toast({ variant: 'destructive', title: de ? 'Fehler' : 'Error', description: error.message }); }
    finally { setIsKicking(false); }
  };

  return <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideCloseButton data-room-info-dialog
        className="flex max-h-[min(88dvh,800px)] min-h-0 w-[calc(100vw-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-3xl border border-slate-200 bg-white p-0 outline-none dark:border-white/10 dark:bg-[#142126] sm:p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{de ? 'Ort, Termin, Beitrittsregeln, Mitglieder und Aktionen für dieses Treffen.' : 'Location, date, joining requirements, members and actions for this meetup.'}</DialogDescription>
        </DialogHeader>
        <header className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-5 sm:px-6 sm:pt-6">
          <ChatRoomAvatar chat={chat} activity={activity} place={place} />
          <div className="min-w-0 flex-1">
            <p className="mb-0.5 text-xs text-slate-500 dark:text-neutral-400">{de ? 'Treffen-Info' : 'Meetup info'}</p>
            <h2 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight text-slate-900 dark:text-neutral-100">{title}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
              {activity && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-white/5 dark:text-neutral-300">{status}</span>}
              <span data-room-member-count>{actions.count}{activity?.maxParticipants ? `/${activity.maxParticipants}` : ''} {de ? 'dabei' : 'joined'}</span>
            </p>
          </div>
          <DialogClose aria-label={de ? 'Schließen' : 'Close'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-neutral-400 dark:hover:bg-white/5"><X className="h-5 w-5" /></DialogClose>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-room-info-body>
          <div className="space-y-6 p-5 sm:p-6">
            {(placeName || address) && <section className="space-y-2">
              <h3 className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-700 dark:text-neutral-200">
                <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-slate-400" />{de ? 'Ort & Adresse' : 'Location & address'}</span>
                {place?.distance != null && <span className="text-xs font-normal text-slate-500 dark:text-neutral-400">{formatDistance(place.distance)}</span>}
              </h3>
              {placeName && <p className="text-sm font-semibold text-slate-900 dark:text-neutral-100">{placeName}</p>}
              {address && <p className="text-xs leading-relaxed text-slate-500 dark:text-neutral-400">{address}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={handleCopyAddress} className={cn(secondaryButton, 'gap-2 text-xs')} disabled={!address}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? (de ? 'Kopiert' : 'Copied') : (de ? 'Adresse kopieren' : 'Copy address')}</Button>
                <Button variant="outline" size="sm" onClick={handleMaps} className={cn(secondaryButton, 'gap-2 text-xs')}><ExternalLink className="h-3.5 w-3.5" />{de ? 'In Maps öffnen' : 'Open in Maps'}</Button>
              </div>
            </section>}

            {activity && <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200">{de ? 'Zum Treffen' : 'About the meetup'}</h3>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                {date && <div><dt className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400"><Calendar className="h-3.5 w-3.5" />{de ? 'Datum & Uhrzeit' : 'Date & time'}</dt><dd className="mt-1.5 font-medium text-slate-800 dark:text-neutral-200">{date}</dd></div>}
                {hostId && <div><dt className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400"><Shield className="h-3.5 w-3.5" />Host</dt><dd className="mt-1.5 font-medium text-slate-800 dark:text-neutral-200">{formatFirstName(members.find(([uid]) => uid === hostId)?.[1].displayName || activity.hostName || chat.hostName, de ? 'Gastgeber' : 'Host')}</dd></div>}
              </dl>
              {activity.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600 dark:text-neutral-300">{activity.description}</p>}
              {actions.isHost && activity.isBoosted && <Button asChild variant="outline" className={cn(secondaryButton, 'gap-2 text-xs')}><Link href={`/activities/${activity.id}/stats`} onClick={() => onOpenChange(false)}><BarChart3 className="h-4 w-4" />{de ? 'Aktivitätsstatistik' : 'Activity statistics'}</Link></Button>}
            </section>}

            {criteria.length > 0 && <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-neutral-200"><SlidersHorizontal className="h-4 w-4 text-slate-400" />{de ? 'Beitritt & Voraussetzungen' : 'Joining & requirements'}</h3>
              <dl className="space-y-2 text-xs">
                {criteria.map(row => <div key={row.key} className="flex items-start justify-between gap-5"><dt className="text-slate-500 dark:text-neutral-400">{row.label}</dt><dd className="max-w-[65%] text-right font-medium text-slate-800 dark:text-neutral-200">{row.value}</dd></div>)}
              </dl>
            </section>}

            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-neutral-200"><Users className="h-4 w-4 text-slate-400" />{de ? 'Mitglieder' : 'Members'} ({actions.count})</h3>
              <ul className="space-y-1">
                {visibleMembers.map(([uid, profile]) => {
                  const self = uid === currentUserId, host = uid === hostId;
                  const label = profile.username ? `@${profile.username.replace(/^@/, '')}` : formatFirstName(profile.displayName, de ? 'Activa-Nutzer' : 'Activa user');
                  const rating = profile.averageRating ?? memberRatings[uid]?.averageRating;
                  const ratingCount = profile.ratingCount ?? memberRatings[uid]?.ratingCount;
                  return <li key={uid} data-room-member className="flex min-w-0 items-center gap-2 py-2">
                    <Link href={self ? '/profile' : `/users/${uid}`} onClick={() => onOpenChange(false)} className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl">
                      <ProfileAvatar className="h-10 w-10 shrink-0" photoURL={profile.photoURL} displayName={profile.displayName} isPremium={profile.isPremium} isCreator={profile.isCreator} isSupporter={profile.isSupporter} level={profile.level || 1} showLevelBadge={false} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm"><span className="truncate font-semibold text-slate-900 group-hover:text-primary dark:text-neutral-100">{label}</span><UserBadge isPremium={profile.isPremium} isSupporter={profile.isSupporter} isCreator={profile.isCreator} size="sm" />{self && <span className="text-xs text-slate-500 dark:text-neutral-400">{de ? '(Du)' : '(You)'}</span>}{host && <span className="text-xs text-slate-500 dark:text-neutral-400">Host</span>}</div>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-neutral-400">{typeof ratingCount === 'number' && ratingCount > 0 && typeof rating === 'number' && Number.isFinite(rating) ? <><Star className="h-3 w-3" />{rating.toFixed(1)} · {ratingCount} {de ? (ratingCount === 1 ? 'Bewertung' : 'Bewertungen') : (ratingCount === 1 ? 'review' : 'reviews')}</> : ratingCount === 0 ? (de ? 'Noch keine Bewertungen' : 'No reviews yet') : (de ? 'Keine Bewertung verfügbar' : 'No rating available')}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                    {actions.isHost && !host && !self && <Button variant="ghost" size="icon" disabled={isKicking || isActing} aria-label={`${label} ${de ? 'entfernen' : 'remove'}`} title={de ? 'Teilnehmer entfernen' : 'Remove participant'} onClick={event => { event.currentTarget.blur(); setParticipantToKick({ uid, displayName: label }); }} className="h-10 w-10 shrink-0 rounded-xl text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"><UserMinus className="h-4 w-4" /></Button>}
                    <MemberFriendActionButton targetUserId={uid} currentUserId={currentUserId} />
                  </li>;
                })}
              </ul>
              {!expanded && members.length > 5 && <Button variant="ghost" className={cn(secondaryButton, 'w-full text-xs')} onClick={() => setExpanded(true)}>{de ? `${members.length - 5} weitere anzeigen` : `Show ${members.length - 5} more`}</Button>}
            </section>
          </div>
        </div>

        <footer className="shrink-0 space-y-2 px-5 pb-5 pt-3 sm:px-6 sm:pb-6">
          {actions.canComplete && <Button onClick={handleComplete} disabled={isActing} className={cn(primaryButton, 'gap-2')} data-room-complete-action>{isActing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{de ? 'Treffen abschließen' : 'Complete meetup'}</Button>}
          {actions.canConfirm && <Button variant="outline" onClick={handleConfirm} disabled={isVoting || actions.hasConfirmed || isActing} className={cn(secondaryButton, 'w-full gap-2')}>{isVoting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{actions.hasConfirmed ? (de ? 'Treffen bestätigt' : 'Meetup confirmed') : (de ? 'Treffen bestätigen' : 'Confirm meetup')}</Button>}
          {actions.canInvite && <Button onClick={handleShare} disabled={actions.spotsLeft === 0 || isActing} variant={actions.canComplete ? 'outline' : 'default'} className={cn(actions.canComplete ? secondaryButton : primaryButton, 'w-full gap-2')}><Share2 className="h-4 w-4" />{actions.spotsLeft === 0 ? (de ? 'Vollbesetzt' : 'Full') : (de ? 'Freunde einladen' : 'Invite friends')}{actions.spotsLeft != null && actions.spotsLeft > 0 && <span className="text-xs font-normal opacity-80">· {actions.spotsLeft} {de ? 'frei' : 'left'}</span>}</Button>}
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" disabled={isActing} className="h-11 w-full gap-2 rounded-xl text-rose-600 shadow-none hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/30"><LogOut className="h-4 w-4" />{de ? 'Treffen & Chat verlassen' : 'Leave meetup & chat'}</Button></AlertDialogTrigger>
            <AlertDialogContent className="rounded-3xl dark:bg-neutral-900">
              <AlertDialogHeader><AlertDialogTitle>{de ? 'Treffen wirklich verlassen?' : 'Leave this meetup?'}</AlertDialogTitle><AlertDialogDescription>{actions.isHost ? (de ? 'Die Host-Rolle wird an ein anderes Mitglied übertragen. Bist du das letzte Mitglied, wird das Treffen gelöscht.' : 'Host ownership transfers to another member. If you are the last member, the meetup is deleted.') : (de ? 'Du verlässt das Treffen und den zugehörigen Chat.' : 'You will leave the meetup and its chat.')}</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>{de ? 'Abbrechen' : 'Cancel'}</AlertDialogCancel><AlertDialogAction disabled={isActing} onClick={handleLeave} className="bg-rose-600 text-white hover:bg-rose-700">{de ? 'Verlassen' : 'Leave'}</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </footer>
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!participantToKick} onOpenChange={value => !value && setParticipantToKick(null)}>
      <AlertDialogContent className="rounded-3xl dark:bg-neutral-900">
        <AlertDialogHeader><AlertDialogTitle>{de ? 'Teilnehmer entfernen?' : 'Remove participant?'}</AlertDialogTitle><AlertDialogDescription>{de ? `Möchtest du ${participantToKick?.displayName || 'dieses Mitglied'} aus Treffen und Chat entfernen? Ein erneuter Beitritt ist danach nicht möglich.` : `Remove ${participantToKick?.displayName || 'this member'} from the meetup and chat? They will not be able to rejoin.`}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>{de ? 'Abbrechen' : 'Cancel'}</AlertDialogCancel><AlertDialogAction disabled={isKicking} onClick={handleKick} className="bg-rose-600 text-white hover:bg-rose-700">{de ? 'Teilnehmer entfernen' : 'Remove participant'}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

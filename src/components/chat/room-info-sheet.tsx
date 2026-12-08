'use client';

import { formatActivityInvitation } from '@/lib/activity-invitation';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/use-language';
import { formatDistance, formatActivityLocationDisplay } from '@/lib/geo-utils';
import { leaveActivity, removeParticipant } from '@/lib/firebase/firestore';
import { useAuth } from '@/hooks/use-auth';
import { format, isToday } from 'date-fns';
import { de, enUS } from 'date-fns/locale';
import { cn, formatFirstName, formatActivityDateRange, formatActivityTimeDisplay } from '@/lib/utils';
import { ChatRoomAvatar } from './chat-room-avatar';
import { MemberFriendActionButton } from './member-friend-action-button';
import { hasRoomActivityEnded } from './room-activity-state';
import { UserBadge } from '@/components/common/UserBadge';
import Link from 'next/link';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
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
} from '@/components/ui/alert-dialog';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { Button } from '@/components/ui/button';
import { Copy, Check, ExternalLink, Share2, LogOut, Users, Calendar, X, UserMinus, MapPin, Shield, ChevronRight } from 'lucide-react';
import type { Chat, Activity, Place } from '@/lib/types';

interface RoomInfoSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: Chat | null;
  activity: Activity | null;
  place: Place | null;
  participants: Chat['participantDetails'] | null | undefined;
  currentUserId?: string;
  onViewPlace?: () => void;
  onBeforeLeave?: () => void;
  onLeaveError?: () => void;
}

export function RoomInfoSheet({
  open,
  onOpenChange,
  chat,
  activity,
  place,
  participants,
  currentUserId,
  onViewPlace,
  onBeforeLeave,
  onLeaveError,
}: RoomInfoSheetProps) {
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isActing, setIsActing] = useState(false);
  const [isKicking, setIsKicking] = useState(false);
  const [participantToKick, setParticipantToKick] = useState<{ uid: string; displayName: string } | null>(null);

  const { userProfile } = useAuth();
  const language = useLanguage();
  const router = useRouter();
  const { toast } = useToast();

  if (!chat || !currentUserId) return null;

  const isHost = activity?.hostId === currentUserId || chat.hostId === currentUserId;

  const isCancelled = activity?.status === 'cancelled';
  const isCompleted = hasRoomActivityEnded(activity);

  // Status Chip
  const getStatusTextAndStyle = () => {
    if (!activity) {
      return {
        text: language === 'de' ? 'Aktiv' : 'Active',
        bg: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-neutral-300',
      };
    }

    const dateObj = typeof activity.activityDate?.toDate === 'function'
      ? activity.activityDate.toDate()
      : activity.activityDate instanceof Date
      ? activity.activityDate
      : null;

    if (isCompleted) {
      return {
        text: language === 'de' ? 'Beendet' : 'Completed',
        bg: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-neutral-300',
      };
    }

    if (activity.status === 'cancelled' || activity.status === 'blacklisted') {
      return {
        text: language === 'de' ? 'Abgesagt' : 'Cancelled',
        bg: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200/50 dark:border-rose-800/50',
      };
    }

    if (dateObj && isToday(dateObj)) {
      return {
        text: language === 'de' ? 'Heute' : 'Today',
        bg: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-neutral-300',
      };
    }

    return {
      text: language === 'de' ? 'Aktiv' : 'Active',
      bg: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-neutral-300',
    };
  };

  const statusChip = getStatusTextAndStyle();

  const renderDate = () => {
    if (!activity) return null;
    const dateRange = formatActivityDateRange(activity.activityDate, activity.activityEndDate, language);
    if (!dateRange) return null;
    const timeDisplay = formatActivityTimeDisplay(activity.activityDate, activity.isTimeFlexible, language);
    return `${dateRange} (${timeDisplay})`;
  };

  const handleCopyAddress = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const addressToCopy = place?.address || activity?.placeAddress || chat.placeName || '';
    if (!addressToCopy) return;

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(addressToCopy);
      setCopied(true);
      toast({
        title: language === 'de' ? 'Kopiert!' : 'Copied!',
        description: language === 'de' ? 'Adresse in Zwischenablage kopiert.' : 'Address copied to clipboard.',
      });
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!activity) return;
    const refCode = userProfile?.referralCode || '';
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/activities/${activity.id}/invite${refCode ? `?ref=${refCode}` : ''}` : '';
    const shareTitle = activity.title || chat.placeName || 'Activa';
    const spotsLeft = (activity.maxParticipants || 0) - (chat.participantIds?.length || 0);
    const shareText = formatActivityInvitation(activity, shareTitle, spotsLeft, language);

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
      } catch (err) {
        console.error('Error sharing:', err);
      }
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      toast({
        title: language === 'de' ? 'Link kopiert!' : 'Link copied!',
        description: language === 'de' ? 'Der Einladungslink wurde kopiert.' : 'The invitation link has been copied.',
      });
    }
  };

  const handleViewPlace = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const address = place?.address || activity?.placeAddress || '';
    const name = place?.name || activity?.placeName || chat.placeName || '';
    const query = address ? `${name}, ${address}` : name;
    if (!query) return;

    if (typeof window !== 'undefined') {
      const isIOS = typeof navigator !== 'undefined' && 
        (/iPad|iPhone|iPod/.test(navigator.userAgent) || 
         (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

      const url = isIOS
        ? `https://maps.apple.com/?q=${encodeURIComponent(query)}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

      window.open(url, '_blank');
    }
  };

  const handleLeaveOrDelete = async () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    onOpenChange(false);

    setTimeout(async () => {
      setIsActing(true);
      try {
        if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        onBeforeLeave?.();
        await leaveActivity(chat.id, currentUserId);
        toast({
          title: language === 'de' ? 'Raum verlassen' : 'Room left',
          description: language === 'de' ? 'Du hast den Raum verlassen.' : 'You have left the room.',
        });
        router.replace('/chat');
      } catch (error: any) {
        onLeaveError?.();
        console.error('Operation failed:', error);
        toast({
          variant: 'destructive',
          title: language === 'de' ? 'Fehler' : 'Error',
          description: error.message || (language === 'de' ? 'Aktion fehlgeschlagen.' : 'Action failed.'),
        });
        setIsActing(false);
      }
    }, 500);
  };

  const handleKickParticipant = async (targetUid: string) => {
    const actId = activity?.id || chat?.activityId || chat?.id;
    if (!actId || !targetUid) return;
    if (isKicking) return;
    setParticipantToKick(null);
    setIsKicking(true);
    try {
      await removeParticipant(actId, targetUid);
      toast({
        title: language === 'de' ? 'Teilnehmer entfernt' : 'Participant removed',
        description: language === 'de' ? 'Der Teilnehmer wurde erfolgreich aus der Aktivität und dem Chat entfernt.' : 'Participant was successfully removed from activity and chat.',
      });
    } catch (error: any) {
      console.error('Kick participant failed:', error);
      toast({
        variant: 'destructive',
        title: language === 'de' ? 'Fehler' : 'Error',
        description: error.message || (language === 'de' ? 'Entfernen fehlgeschlagen.' : 'Removal failed.'),
      });
    } finally {
      setIsKicking(false);
    }
  };

  const participantEntries = participants ? Object.entries(participants) : [];
  const visibleParticipants = isExpanded ? participantEntries : participantEntries.slice(0, 5);
  const remainingCount = participantEntries.length - 5;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        data-room-info-dialog
        className="p-0 sm:p-0 w-[calc(100vw-1.5rem)] max-w-xl max-h-[min(88dvh,760px)] min-h-0 gap-0 rounded-3xl overflow-hidden outline-none border border-slate-200 dark:border-white/10 bg-white dark:bg-[#142126] flex flex-col"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{activity?.title || chat?.placeName || 'Chat Info'}</DialogTitle>
          <DialogDescription>
            {language === 'de'
              ? 'Raumspezifische Details und Einstellungen'
              : 'Room specific details and settings'}
          </DialogDescription>
        </DialogHeader>

        {/* Header Bar */}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <ChatRoomAvatar chat={chat} activity={activity} place={place} />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-neutral-100 line-clamp-2 leading-snug tracking-tight">
                {activity?.title || chat?.placeName}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                <span
                  className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium',
                    statusChip.bg
                  )}
                >
                  {statusChip.text}
                </span>
                {activity?.maxParticipants && (
                  <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                    {participantEntries.length}/{activity.maxParticipants} {language === 'de' ? 'Plätze' : 'spots'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <DialogClose aria-label={language === 'de' ? 'Schließen' : 'Close'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="h-5 w-5" />
          </DialogClose>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="p-5 space-y-6 sm:p-6">
            {/* Ort Sektion */}
            {(place || activity?.placeAddress || chat?.placeName) && (
              <section className="space-y-2">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200 flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-slate-400" />
                    <span>{language === 'de' ? 'Ort & Adresse' : 'Location & Address'}</span>
                  </h3>
                  {place?.distance !== undefined && place?.distance !== null && formatDistance(place.distance) && (
                    <span className="text-xs text-slate-500 dark:text-neutral-400">
                      {formatDistance(place.distance)}
                    </span>
                  )}
                </div>
                <div className="font-semibold text-sm text-slate-900 dark:text-neutral-100 leading-snug">
                  {place?.name || activity?.placeName || chat?.placeName}
                </div>
                <div className="text-xs font-medium text-slate-500 dark:text-neutral-400 mt-1 leading-normal">
                  {place?.address || (activity ? formatActivityLocationDisplay(activity) : (chat?.placeName || ''))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyAddress()}
                    className="h-11 rounded-xl text-xs font-medium px-3 bg-transparent border-slate-200 dark:border-white/10 text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-white/5 gap-2 shadow-none"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 text-slate-400" />}
                    <span>
                      {copied
                        ? language === 'de'
                          ? 'Kopiert!'
                          : 'Copied!'
                        : language === 'de'
                        ? 'Adresse kopieren'
                        : 'Copy Address'}
                    </span>
                  </Button>
                  {(place || activity?.placeAddress || chat.placeName) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleViewPlace}
                      className="h-11 rounded-xl text-xs font-medium px-3 bg-transparent border-slate-200 dark:border-white/10 text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-white/5 gap-2 shadow-none"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      <span>{language === 'de' ? 'In Maps öffnen' : 'View in Maps'}</span>
                    </Button>
                  )}
                </div>
              </section>
            )}

            {/* Raumdetails */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
                {language === 'de' ? 'Zum Treffen' : 'About the meetup'}
              </h3>
              
              <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                <div className="flex min-w-0 flex-col">
                  <span className="text-xs text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{language === 'de' ? 'Datum & Uhrzeit' : 'Date & Time'}</span>
                  </span>
                  <span className="text-sm font-medium text-slate-800 dark:text-neutral-200 mt-1.5 leading-snug">
                    {renderDate() || '...'}
                  </span>
                </div>

                <div className="flex min-w-0 flex-col">
                  <span className="text-xs text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    <span>{language === 'de' ? 'Teilnehmer' : 'Participants'}</span>
                  </span>
                  <span className="text-sm font-medium text-slate-800 dark:text-neutral-200 mt-1.5">
                    {activity?.participantIds?.length || chat.participantIds?.length || 0}
                    {activity?.maxParticipants ? ` / ${activity.maxParticipants}` : ''} {language === 'de' ? 'Personen' : 'people'}
                  </span>
                </div>

                {activity?.hostName && (
                  <div className="flex flex-col col-span-2">
                    <span className="text-xs text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5" />
                      <span>{language === 'de' ? 'Host / Ersteller' : 'Host / Creator'}</span>
                    </span>
                    <span className="text-sm font-medium text-slate-900 dark:text-neutral-100 mt-1.5">
                      {formatFirstName(activity.hostName, 'User')}
                    </span>
                  </div>
                )}

                {activity?.description && (
                  <div className="flex flex-col col-span-2">
                    <span className="text-xs text-slate-500 dark:text-neutral-400">
                      {language === 'de' ? 'Beschreibung' : 'Description'}
                    </span>
                    <p className="text-sm text-slate-700 dark:text-neutral-300 mt-1.5 leading-relaxed whitespace-pre-wrap break-words">
                      {activity.description}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Teilnehmer-Sektion */}
            {participantEntries.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200 flex items-center gap-2">
                    <Users className="h-4 w-4 text-slate-400" />
                    <span>{language === 'de' ? 'Im Raum' : 'In the Room'} ({participantEntries.length})</span>
                  </h3>
                </div>

                <div className="space-y-2">
                  {visibleParticipants.map(([uid, p]) => {
                    const isUserHost = uid === activity?.hostId || uid === chat.hostId;
                    const isCurrentUser = uid === currentUserId;
                    const usernameText = p.username ? `@${p.username.replace(/^@/, '')}` : formatFirstName(p.displayName, language === 'de' ? 'Activa-Nutzer' : 'Activa user');

                    return (
                      <div
                        key={uid}
                        className="flex items-center justify-between gap-2 py-2 rounded-xl group"
                      >
                        <Link
                          href={currentUserId === uid ? '/profile' : `/users/${uid}`}
                          className="flex items-center gap-3 flex-1 min-w-0"
                          onClick={() => onOpenChange(false)}
                        >
                          <ProfileAvatar
                            className="h-10 w-10"
                            photoURL={p.photoURL}
                            displayName={p.displayName}
                            isPremium={p.isPremium}
                            isCreator={p.isCreator}
                            isSupporter={p.isSupporter}
                            level={p.level || 1}
                            showLevelBadge={false}
                          />
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-slate-900 dark:text-neutral-100 truncate group-hover:text-primary transition-colors">
                                {usernameText}
                              </span>
                              <UserBadge isPremium={p.isPremium} isSupporter={p.isSupporter} isCreator={p.isCreator} size="sm" />
                              {isCurrentUser && (
                                <span className="text-xs text-slate-500 dark:text-neutral-400">
                                  {language === 'de' ? '(Du)' : '(You)'}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-500 dark:text-neutral-400">
                              Lv. {p.level || 1}
                            </span>
                          </div>
                        </Link>

                        <div className="flex items-center gap-2 pr-1">
                          {isUserHost && (
                            <span className="text-xs font-medium text-slate-500 dark:text-neutral-400">
                              Host
                            </span>
                          )}
                          {((activity?.hostId === currentUserId || chat?.hostId === currentUserId) && !isUserHost && !isCurrentUser) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isKicking}
                              onClick={(e) => {
                                e.stopPropagation();
                                (e.currentTarget as HTMLElement)?.blur();
                                setParticipantToKick({ uid, displayName: p.displayName || 'Nutzer' });
                              }}
                              className="h-7 px-2 rounded-lg text-[10px] font-bold text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            >
                              <UserMinus className="h-3 w-3 mr-1" />
                              {language === 'de' ? 'Entfernen' : 'Remove'}
                            </Button>
                          )}
                          <MemberFriendActionButton
                            targetUserId={uid}
                            currentUserId={currentUserId || ''}
                          />
                          <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-primary transition-colors" />
                        </div>
                      </div>
                    );
                  })}

                  {!isExpanded && remainingCount > 0 && (
                    <button
                      onClick={() => setIsExpanded(true)}
                      className="w-full min-h-11 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition-colors text-sm font-medium text-slate-600 dark:text-neutral-300"
                    >
                      {language === 'de'
                        ? `+ ${remainingCount} weitere anzeigen`
                        : `+ show ${remainingCount} more`}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Aktionen */}
            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
                {language === 'de' ? 'Aktionen' : 'Actions'}
              </h3>
              <div className="flex flex-col gap-2.5">
                {activity && activity.status === 'active' && !isCancelled && !isCompleted && (() => {
                  const spotsLeft = (activity.maxParticipants || 0) - (chat.participantIds?.length || 0);
                  if (spotsLeft <= 0) {
                    return (
                      <Button
                        disabled
                        className="w-full h-12 rounded-2xl font-bold bg-slate-100 dark:bg-neutral-800 text-slate-400 dark:text-neutral-500 flex items-center justify-center gap-2 shadow-none border-none"
                      >
                        <Share2 className="h-4 w-4" />
                        <span>{language === 'de' ? 'Vollbesetzt' : 'Full'}</span>
                      </Button>
                    );
                  }
                  return (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-500 dark:text-neutral-400">
                          {spotsLeft === 1 
                            ? (language === 'de' ? 'Noch 1 Platz frei' : '1 spot left') 
                            : (language === 'de' ? `Noch ${spotsLeft} Plätze frei` : `${spotsLeft} spots left`)}
                        </span>
                      </div>
                      <Button
                        onClick={handleShare}
                        className="w-full h-11 rounded-xl font-semibold bg-[#2d6b50] hover:bg-[#24583f] dark:bg-[#246b54] dark:hover:bg-[#2e7d63] text-white flex items-center justify-center gap-2 shadow-none"
                      >
                        <Share2 className="h-4 w-4" />
                        <span>{language === 'de' ? 'Freunde einladen' : 'Invite Friends'}</span>
                      </Button>
                    </div>
                  );
                })()}

                {/* Normal Leave Button */}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="destructive"
                      disabled={isActing}
                      className="w-full h-11 rounded-xl font-medium bg-transparent text-rose-600 hover:bg-rose-50 dark:bg-transparent dark:text-rose-400 dark:hover:bg-rose-950/30 flex items-center justify-center gap-2 shadow-none border-none transition-colors mt-1"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>{language === 'de' ? 'Raum verlassen' : 'Leave Room'}</span>
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="rounded-3xl border-none shadow-2xl dark:bg-neutral-900">
                    <AlertDialogHeader>
                      <AlertDialogTitle className="text-xl font-black dark:text-neutral-100">
                        {language === 'de' ? 'Raum wirklich verlassen?' : 'Really leave room?'}
                      </AlertDialogTitle>
                      <AlertDialogDescription className="text-sm font-medium text-slate-500 dark:text-neutral-400 leading-relaxed">
                        {isHost
                          ? (language === 'de' ? 'Da du der Host bist, wird die Host-Rolle auf ein anderes Mitglied übertragen. Falls du der letzte Teilnehmer bist, wird der Raum gelöscht.' : 'Since you are the host, host ownership will be transferred to another member. If you are the last participant, the meetup will be deleted.')
                          : (language === 'de' ? 'Du verlässt den Chat und die Aktivität. Du kannst später wieder beitreten, solange Plätze frei sind.' : 'You will leave the chat and activity. You can join again later as long as spaces are available.')}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="flex flex-col sm:flex-row gap-2 mt-4">
                      <AlertDialogCancel className="rounded-xl font-bold h-11 border-none bg-slate-100 dark:bg-neutral-800 dark:text-neutral-300">
                        {language === 'de' ? 'Abbrechen' : 'Cancel'}
                      </AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleLeaveOrDelete}
                        className="bg-rose-500 hover:bg-rose-600 text-white rounded-xl font-black h-11 border-none shadow-md shadow-rose-200 dark:shadow-none"
                      >
                        {language === 'de' ? 'Ja, verlassen' : 'Yes, leave'}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>

      <AlertDialog open={!!participantToKick} onOpenChange={(open) => !open && setParticipantToKick(null)}>
        <AlertDialogContent className="rounded-3xl border-none dark:bg-neutral-900">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-black text-xl">
              {language === 'de' ? 'Teilnehmer entfernen?' : 'Remove participant?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm font-medium text-slate-500 dark:text-neutral-400">
              {language === 'de'
                ? `Möchtest du ${participantToKick?.displayName || 'diesen Teilnehmer'} wirklich aus der Aktivität und dem zugehörigen Gruppenchat entfernen? Der Nutzer kann danach nicht mehr beitreten.`
                : `Are you sure you want to remove ${participantToKick?.displayName || 'this participant'} from the activity and associated chat? The user will not be able to rejoin.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl font-bold">
              {language === 'de' ? 'Abbrechen' : 'Cancel'}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => participantToKick && handleKickParticipant(participantToKick.uid)}
              className="bg-rose-500 hover:bg-rose-600 text-white font-black rounded-xl"
            >
              {language === 'de' ? 'Teilnehmer entfernen' : 'Remove participant'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}


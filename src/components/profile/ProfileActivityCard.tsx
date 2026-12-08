'use client';

import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { de, enUS } from 'date-fns/locale';
import { CalendarDays, ChevronRight, MapPin, Star } from 'lucide-react';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { ChatRoomAvatar } from '@/components/chat/chat-room-avatar';
import { useLanguage } from '@/hooks/use-language';
import { cn, toDateObject } from '@/lib/utils';
import { formatActivityLocationDisplay } from '@/lib/geo-utils';
import type { Activity } from '@/lib/types';

interface ProfileActivityCardProps {
  activity: Activity;
  user: any;
  onJoin: (activity: Activity) => void;
  compact?: boolean;
}

export function ProfileActivityCard({ activity, compact = false }: ProfileActivityCardProps) {
  const language = useLanguage();
  const router = useRouter();
  const locale = language === 'de' ? de : enUS;

  const participantIds = activity.participantIds || [];
  const previewList = activity.participantsPreview || [];
  const activityDate = toDateObject(activity.activityDate);

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea, [role="button"], [data-card-interactive]')) {
      return;
    }
    if (activity.id) {
      router.push(`/activities/${activity.id}`);
    }
  };

  return (
    <div
      onClick={handleCardClick}
      role={activity.id ? 'link' : undefined}
      tabIndex={activity.id ? 0 : undefined}
      onKeyDown={event => {
        if (event.target === event.currentTarget && activity.id && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          router.push(`/activities/${activity.id}`);
        }
      }}
      data-profile-activity-card
      className={cn(
        "group relative flex h-full w-full min-w-0 cursor-pointer items-stretch gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 transition-colors hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-white/10 dark:bg-[#142126]",
        !compact && "mb-4 sm:gap-4 sm:p-4"
      )}
    >
      <ChatRoomAvatar activity={activity} className="h-auto min-h-24 w-20 self-stretch rounded-xl sm:w-24" />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 py-0.5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <h4 className="min-w-0 line-clamp-2 text-sm font-semibold leading-snug text-slate-900 dark:text-neutral-100 sm:text-base">
              {activity.title || activity.placeName || (language === 'de' ? 'Treffen' : 'Meetup')}
            </h4>
            {(activity as Activity & { isNew?: boolean }).isNew && (
              <span className="flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <Star className="h-3 w-3" aria-hidden="true" />{language === 'de' ? 'Neu' : 'New'}
              </span>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{activityDate ? format(activityDate, language === 'de' ? 'eee, d. MMM' : 'eee, MMM d', { locale }) : (language === 'de' ? 'Termin offen' : 'Date to be decided')}</span>
          </div>
          {activity.placeAddress && (
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{formatActivityLocationDisplay(activity)}</span>
            </div>
          )}
          {!compact && activity.description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-neutral-400">{activity.description}</p>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex shrink-0 -space-x-1.5">
            {previewList.slice(0, compact ? 2 : 3).map((p, i) => (
              <ProfileAvatar key={i} className="h-6 w-6 border-2 border-white dark:border-[#142126]" photoURL={p.photoURL} displayName={p.displayName} />
            ))}
          </div>
          <span className="min-w-0 truncate text-xs text-slate-600 dark:text-neutral-300">
            {participantIds.length}{activity.maxParticipants ? `/${activity.maxParticipants}` : ''} {language === 'de' ? 'dabei' : 'joined'}
          </span>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 self-center text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-300" aria-hidden="true" />
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { CalendarDays, Clock3, MapPin } from 'lucide-react';
import { ChatRoomAvatar } from '@/components/chat/chat-room-avatar';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { formatActivityDateRange, formatActivityTimeDisplay } from '@/lib/utils';
import { formatActivityLocationDisplay, formatDistance } from '@/lib/geo-utils';
import type { Activity } from '@/lib/types';

interface ExploreCardContentProps {
  activity: Activity;
  distance: number | null;
  categoryLabel: string;
  language: 'de' | 'en';
}

/** Presentation only: swipe, details and joining remain controlled by the Explore page. */
export function ExploreCardContent({ activity, distance, categoryLabel, language }: ExploreCardContentProps) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const de = language === 'de';
  const count = new Set(activity.participantIds || []).size;
  const capacity = activity.maxParticipants && activity.maxParticipants > 0 ? activity.maxParticipants : null;
  const spotsLeft = capacity === null ? null : Math.max(0, capacity - count);
  const date = formatActivityDateRange(activity.activityDate, activity.activityEndDate, language);
  const time = formatActivityTimeDisplay(activity.activityDate, activity.isTimeFlexible, language);
  const members = [
    ...(activity.hostId ? [{ uid: activity.hostId, photoURL: activity.hostPhotoURL, displayName: activity.hostName }] : []),
    ...(activity.participantsPreview || []),
  ].filter((member, index, list) => list.findIndex(other => other.uid === member.uid) === index).slice(0, 3);

  return (
    <div data-explore-card-content className="flex h-full min-h-0 flex-col bg-white dark:bg-[#142126]">
      <div className="relative min-h-28 flex-1 overflow-hidden bg-slate-100 dark:bg-[#1b3432]">
        {activity.imageUrl && failedPhoto !== activity.imageUrl ? <img src={activity.imageUrl} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setFailedPhoto(activity.imageUrl || null)} className="absolute inset-0 h-full w-full object-cover" /> : <ChatRoomAvatar activity={activity} className="absolute inset-0 h-full w-full rounded-none ring-0 dark:ring-0" />}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/50 to-transparent px-4 pb-3 pt-10 text-white">
          <span className="max-w-[70%] truncate rounded-lg bg-black/30 px-2 py-1 text-xs backdrop-blur-sm">{categoryLabel}</span>
          {distance !== null && <span className="flex shrink-0 items-center gap-1 rounded-lg bg-black/30 px-2 py-1 text-xs backdrop-blur-sm"><MapPin className="h-3 w-3" />{formatDistance(distance)}</span>}
        </div>
      </div>

      <div className="shrink-0 space-y-3 p-4 sm:p-5">
        <div className="space-y-1.5">
          <h2 className="line-clamp-2 text-xl font-semibold leading-snug tracking-tight text-slate-900 dark:text-neutral-100">{activity.title || activity.placeName || (de ? 'Treffen' : 'Meetup')}</h2>
          {(activity.placeAddress || activity.placeName) && <p className="truncate text-xs text-slate-500 dark:text-neutral-400">{formatActivityLocationDisplay(activity) || activity.placeName}</p>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-neutral-300">
          <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />{date || (de ? 'Termin offen' : 'Date to be decided')}</span>
          <span className="flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5 shrink-0 text-slate-400" />{time}</span>
        </div>
        {activity.description && <p className="line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-neutral-400">{activity.description}</p>}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex -space-x-2" aria-hidden="true">
            {members.map(member => <ProfileAvatar key={member.uid} className="h-7 w-7 border-2 border-white shadow-none dark:border-[#142126]" photoURL={member.photoURL} displayName={member.displayName} showLevelBadge={false} />)}
          </div>
          <p className="text-right text-xs text-slate-600 dark:text-neutral-300"><span>{count}{capacity ? `/${capacity}` : ''} {de ? 'dabei' : 'joined'}</span>{spotsLeft !== null && <span className={spotsLeft > 0 ? 'ml-2 text-emerald-700 dark:text-emerald-300' : 'ml-2 text-slate-500 dark:text-neutral-400'}>· {spotsLeft === 0 ? (de ? 'Vollbesetzt' : 'Full') : `${spotsLeft} ${de ? 'frei' : 'left'}`}</span>}</p>
        </div>
      </div>
    </div>
  );
}

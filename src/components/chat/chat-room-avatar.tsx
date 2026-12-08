'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Bike, CircleDot, Clapperboard, Coffee, Dices, Dumbbell, Landmark, Mountain, PawPrint, ShoppingBag, Trees, Users, Utensils, Waves, type LucideIcon } from 'lucide-react';
import type { Activity, Chat, Place } from '@/lib/types';
import { getRoomVisualCategory } from '@/lib/tag-config';
import { cn } from '@/lib/utils';
import { getSpotIllustrationArtwork } from '@/components/activa/spot-illustration-artwork';
import { getSpotIllustrationSubject, type SpotIllustrationSubject } from '@/components/activa/spot-illustration-subject';

const fallbackIcons: Partial<Record<SpotIllustrationSubject, LucideIcon>> = {
  pool: Waves, beach: Waves, lake: Waves, wellness: Waves,
  park: Trees, hiking: Mountain, climbing: Mountain, cycling: Bike,
  seal: PawPrint, deer: PawPrint, aquarium: Waves,
  cinema: Clapperboard, coffee: Coffee, bar: Coffee,
  food: Utensils, sushi: Utensils, pizza: Utensils,
  bowling: CircleDot, minigolf: CircleDot, boardgames: Dices, arcade: Dices,
  fitness: Dumbbell, museum: Landmark, sightseeing: Landmark, shopping: ShoppingBag,
};

export function ChatRoomAvatar({ chat, activity = null, place = null, className }: {
  chat?: Chat | null;
  activity?: Activity | null;
  place?: Place | null;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const visual = getRoomVisualCategory({ activity, place, chat });
  const artwork = getSpotIllustrationArtwork(visual);
  const FallbackIcon = fallbackIcons[getSpotIllustrationSubject(visual)] || Users;

  return (
    <div
      aria-hidden="true"
      data-chat-room-avatar
      className={cn('relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#e7f0e9] text-[#2d6b50] ring-1 ring-black/5 dark:bg-[#1b3432] dark:text-[#a1dec1] dark:ring-white/10', className)}
    >
      {artwork && failedSrc !== artwork.src ? (
        <Image
          src={artwork.src}
          alt=""
          fill
          unoptimized
          sizes="56px"
          className="object-cover"
          style={{ objectPosition: artwork.mobileObjectPosition }}
          onError={() => setFailedSrc(artwork.src)}
        />
      ) : <FallbackIcon className="h-6 w-6" strokeWidth={1.75} />}
    </div>
  );
}

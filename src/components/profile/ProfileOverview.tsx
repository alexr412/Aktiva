'use client';

import { Camera, ChevronRight, Edit3, Settings2, Share2, Star, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProfileAvatar } from '@/components/ui/profile-avatar';
import { UserBadge } from '@/components/common/UserBadge';
import { TrophyXpPopover } from './TrophyXpPopover';
import { useLanguage } from '@/hooks/use-language';
import { useToast } from '@/hooks/use-toast';
import { shareOrCopyReferralLink } from '@/lib/referral';
import { LEVEL_THRESHOLDS, getLevelTitle } from '@/lib/levels';
import type { UserProfile } from '@/lib/types';

interface ProfileOverviewProps {
  profile: UserProfile | null;
  displayName: string;
  age: number | null;
  activeCount: number;
  ratingCount: number;
  averageRating: number;
  onEdit: () => void;
  onPhoto: () => void;
  onCustomize: () => void;
  onCopyUsername: () => void;
  onReviews: () => void;
  onStat: (index: number) => void;
}

export function ProfileOverview({ profile, displayName, age, activeCount, ratingCount, averageRating,
  onEdit, onPhoto, onCustomize, onCopyUsername, onReviews, onStat }: ProfileOverviewProps) {
  const language = useLanguage();
  const de = language === 'de';
  const { toast } = useToast();
  const level = profile?.level || 1;
  const points = profile?.pointsLifetime || 0;
  const nextThreshold = LEVEL_THRESHOLDS[level] || LEVEL_THRESHOLDS[99];
  const previousThreshold = LEVEL_THRESHOLDS[level - 1];
  const progress = Math.max(0, Math.min(100, ((points - previousThreshold) / (nextThreshold - previousThreshold)) * 100));
  const stats = [
    { label: de ? 'Aktive Treffen' : 'Active meetups', value: activeCount },
    { label: de ? 'Freunde' : 'Friends', value: profile?.friends?.length || 0 },
    { label: de ? 'Bewertungen' : 'Reviews', value: ratingCount },
  ];

  const invite = async () => {
    if (!profile?.referralCode) return;
    const result = await shareOrCopyReferralLink({ referralCode: profile.referralCode, language });
    if (result.action === 'copy') toast({
      variant: result.success ? 'default' : 'destructive',
      title: result.success ? (de ? 'Einladungslink kopiert' : 'Invite link copied') : (de ? 'Kopieren fehlgeschlagen' : 'Copy failed'),
    });
  };

  return (
    <section data-profile-overview className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-10">
      <div className="min-w-0 space-y-4">
        <div className="flex items-center gap-4">
          <button type="button" onClick={onPhoto} aria-label={de ? 'Profilfoto ändern' : 'Change profile photo'} className="relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background">
            <ProfileAvatar className="h-20 w-20 sm:h-24 sm:w-24" photoURL={profile?.photoURL || ''} displayName={displayName}
              isPremium={profile?.isPremium} isCreator={profile?.isCreator} isSupporter={profile?.isSupporter}
              level={level} equippedBorder={profile?.equippedBorder} showLevelBadge={false} />
            <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-slate-100 text-slate-600 dark:bg-[#24343a] dark:text-neutral-200"><Camera className="h-3.5 w-3.5" /></span>
          </button>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words text-2xl font-semibold leading-tight tracking-tight text-slate-900 dark:text-neutral-100">{displayName}{age ? <span className="font-normal text-slate-500 dark:text-neutral-400">, {age}</span> : null}</h2>
              <UserBadge isPremium={profile?.isPremium} isSupporter={profile?.isSupporter} isCreator={profile?.isCreator} />
            </div>
            {profile?.username && <button type="button" onClick={onCopyUsername} title={de ? 'Nutzernamen kopieren' : 'Copy username'} className="max-w-full truncate text-sm text-slate-500 hover:text-primary dark:text-neutral-400">@{profile.username}</button>}
            {ratingCount > 0 && <button type="button" onClick={onReviews} className="flex min-h-8 items-center gap-1.5 text-xs text-slate-600 hover:text-primary dark:text-neutral-300" aria-label={`${averageRating.toFixed(1)} · ${ratingCount} ${de ? 'Bewertungen ansehen' : 'View reviews'}`}>
              <Star className="h-3.5 w-3.5 text-slate-500 dark:text-neutral-400" /><span className="font-medium">{averageRating.toFixed(1)}</span><span className="text-slate-400 dark:text-neutral-500">· {ratingCount} {de ? (ratingCount === 1 ? 'Bewertung' : 'Bewertungen') : (ratingCount === 1 ? 'review' : 'reviews')}</span>
            </button>}
          </div>
        </div>

        {profile?.bio ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-600 dark:text-neutral-300">{profile.bio}</p> :
          <button type="button" onClick={onEdit} className="flex min-h-8 items-center gap-2 text-sm text-slate-500 hover:text-primary dark:text-neutral-400"><Edit3 className="h-3.5 w-3.5" />{de ? 'Erzähl etwas über dich' : 'Tell us a little about yourself'}</button>}

        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100/70 p-1 dark:bg-white/[0.035]">
          {stats.map((stat, index) => <button key={stat.label} type="button" onClick={() => onStat(index)} className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 transition-colors hover:bg-white dark:hover:bg-white/5">
            <span className="text-xl font-semibold leading-none text-slate-900 dark:text-neutral-100">{stat.value}</span>
            <span className="text-xs text-slate-500 dark:text-neutral-400">{stat.label}</span>
          </button>)}
        </div>

        <div className="flex gap-2">
          <Button variant="outline" onClick={onEdit} className="h-11 flex-1 gap-2 rounded-xl border-slate-200 bg-transparent font-medium shadow-none dark:border-white/10 dark:hover:bg-white/5 sm:flex-none"><Edit3 className="h-4 w-4" />{de ? 'Profil bearbeiten' : 'Edit profile'}</Button>
          <Button variant="ghost" onClick={onCustomize} className="h-11 gap-2 rounded-xl px-3 font-medium text-slate-500 dark:text-neutral-400"><Settings2 className="h-4 w-4" />{de ? 'Anpassen' : 'Customize'}</Button>
        </div>
      </div>

      {profile && <div className="min-w-0 space-y-3">
        <div className="rounded-2xl bg-white p-4 dark:bg-[#142126] sm:p-5" data-profile-progress>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800 dark:text-neutral-200">Level {level} <span className="font-normal text-slate-500 dark:text-neutral-400">· {getLevelTitle(level, language, profile.equippedTitle)}</span></p>
              <p className="mt-1 text-xs text-slate-500 dark:text-neutral-400">{points} XP {de ? 'gesammelt' : 'earned'}</p>
            </div>
            <TrophyXpPopover language={language} align="end"><span className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 dark:text-neutral-400" title={de ? 'Fortschritt und Belohnungen' : 'Progress and rewards'}><Trophy className="h-5 w-5" /></span></TrophyXpPopover>
          </div>
          {level < 100 ? <>
            <div role="progressbar" aria-label={de ? 'Fortschritt zum nächsten Level' : 'Progress to next level'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{width: `${progress}%`}} /></div>
            <p className="mt-2 text-xs text-slate-500 dark:text-neutral-400">{nextThreshold - points} XP {de ? 'bis' : 'to'} Level {level + 1}</p>
          </> : <p className="mt-3 text-xs text-slate-500 dark:text-neutral-400">{de ? 'Maximales Level erreicht' : 'Maximum level reached'}</p>}
        </div>
        {profile.referralCode && <button type="button" onClick={invite} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.035]">
          <Share2 className="h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-700 dark:text-neutral-200">{de ? 'Freunde zu Activa einladen' : 'Invite friends to Activa'}</span><span className="mt-0.5 block text-xs text-slate-500 dark:text-neutral-400">{de ? 'Dein Code' : 'Your code'}: {profile.referralCode}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>}
      </div>}
    </section>
  );
}

'use client';

import React, { type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface MinimumAgeScreenProps {
  language: 'de' | 'en';
  underAge: boolean;
  birthday: string;
  saving: boolean;
  error: string;
  onBirthdayChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onSignOut: () => void;
}

export function MinimumAgeScreen({ language, underAge, birthday, saving, error, onBirthdayChange, onSubmit, onSignOut }: MinimumAgeScreenProps) {
  const de = language === 'de';
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-6 sm:p-8">
      <section aria-labelledby="minimum-age-heading" className="my-auto w-full max-w-md shrink-0 self-center overflow-hidden rounded-3xl bg-card text-card-foreground shadow-sm">
        <div className="relative h-36 overflow-hidden sm:h-44">
          <img src="/assets/spot-illustrations/modern-v4/cafe.webp" alt="" className="h-full w-full object-cover object-[center_42%]" />
        </div>
        <div className="px-6 pb-6 pt-6 sm:px-8 sm:pb-7 sm:pt-7">
          <p className="mb-4 text-sm font-semibold text-muted-foreground">Activa · {de ? 'Gemeinsam unterwegs' : 'Better together'}</p>
          <h1 id="minimum-age-heading" className="text-[26px] font-bold leading-tight tracking-tight sm:text-3xl">
            {underAge ? (de ? 'Activa ist ab 16' : 'Activa is for ages 16+') : (de ? 'Bevor es losgeht' : 'Before you get started')}
          </h1>
          <p id="minimum-age-description" className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {underAge
              ? (de ? 'Ab deinem 16. Geburtstag kannst du hier Treffen entdecken und neue Leute kennenlernen. Dein Geburtsdatum ist falsch? Unser Support hilft dir.' : 'From your 16th birthday, you can discover meetups and meet new people here. Is your date of birth incorrect? Our support team can help.')
              : (de ? 'Activa ist ab 16 Jahren. Bestätige einmal dein Geburtsdatum, dann kannst du gemeinsam mit anderen losziehen.' : 'Activa is for ages 16 and up. Confirm your date of birth once, then start exploring with others.')}
          </p>
          {!underAge && (
            <form onSubmit={onSubmit} className="mt-6 space-y-4" aria-busy={saving}>
              <div className="space-y-2">
                <label htmlFor="minimum-age-birthday" className="block text-sm font-medium">{de ? 'Dein Geburtsdatum' : 'Your date of birth'}</label>
                <Input id="minimum-age-birthday" name="birthday" type="date" autoComplete="bday" required min="1900-01-01" value={birthday} disabled={saving}
                  aria-invalid={Boolean(error)} aria-describedby={error ? 'minimum-age-description minimum-age-error' : 'minimum-age-description'}
                  onChange={event => onBirthdayChange(event.target.value)}
                  className="h-12 min-w-0 rounded-xl border-border bg-background px-4 text-base font-normal [color-scheme:light] dark:[color-scheme:dark] lg:text-base" />
                {error && <p id="minimum-age-error" role="alert" className="text-sm leading-relaxed text-red-700 dark:text-red-300">{error}</p>}
              </div>
              <Button type="submit" disabled={saving || !birthday} className="h-12 w-full rounded-xl bg-[#24634f] text-base font-semibold text-white hover:bg-[#1c503f] disabled:bg-muted disabled:text-muted-foreground dark:bg-[#2d745a] dark:hover:bg-[#348767] dark:disabled:bg-muted">
                {saving ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : null}
                {saving ? (de ? 'Wird gespeichert …' : 'Saving …') : (de ? 'Weiter zu Activa' : 'Continue to Activa')}
                {!saving && <ArrowRight aria-hidden="true" />}
              </Button>
            </form>
          )}
          {underAge && <Button asChild className="mt-6 h-12 w-full rounded-xl"><a href="mailto:roetzbusiness@gmail.com">{de ? 'Support kontaktieren' : 'Contact support'}</a></Button>}
          <nav aria-label={de ? 'Hilfe und Konto' : 'Help and account'} className="mt-4 flex flex-wrap items-center justify-center gap-x-5 text-xs text-muted-foreground">
            <Link href="/privacy" className="inline-flex min-h-11 items-center rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{de ? 'Datenschutz' : 'Privacy'}</Link>
            {!underAge && <a href="mailto:roetzbusiness@gmail.com" className="inline-flex min-h-11 items-center rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Support</a>}
            <button type="button" disabled={saving} onClick={onSignOut} className="inline-flex min-h-11 items-center rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{de ? 'Abmelden' : 'Sign out'}</button>
          </nav>
        </div>
      </section>
    </div>
  );
}

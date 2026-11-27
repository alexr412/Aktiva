'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { signOut } from '@/lib/firebase/auth';
import { updateUserProfile } from '@/lib/firebase/firestore';
import { MINIMUM_AGE, ageFromBirthday, meetsMinimumAge } from '@/lib/minimum-age';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function MinimumAgeGate({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading } = useAuth();
  const language = useLanguage();
  const pathname = usePathname();
  const [birthday, setBirthday] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const publicPage = ['/login', '/signup', '/onboarding', '/terms', '/privacy', '/imprint', '/licenses', '/accessibility', '/cancellation', '/reset-password', '/auth/action'].includes(pathname)
    || pathname.startsWith('/settings') || /\/(?:activities|activity)\/[^/]+\/invite$/.test(pathname);
  const age = ageFromBirthday(userProfile?.birthday);
  if (loading || !user || !userProfile || publicPage || age !== null && age >= MINIMUM_AGE) return <>{children}</>;
  const underAge = age !== null && age < MINIMUM_AGE;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!meetsMinimumAge(birthday)) { setError(language === 'de' ? 'Activa ist ab 16 Jahren verfügbar.' : 'Activa is available from age 16.'); return; }
    setSaving(true);
    try { await updateUserProfile(user.uid, { birthday, age: ageFromBirthday(birthday)! }); }
    catch { setError(language === 'de' ? 'Speichern fehlgeschlagen. Bitte versuche es erneut.' : 'Could not save. Please try again.'); }
    finally { setSaving(false); }
  };
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <section className="w-full max-w-sm space-y-5">
        <h1 className="text-2xl font-bold">{language === 'de' ? 'Gemeinsam unterwegs – ab 16' : 'Meet and explore – ages 16+'}</h1>
        <p className="text-muted-foreground">{underAge
          ? (language === 'de' ? 'Activa steht dir ab deinem 16. Geburtstag zur Verfügung. Bei einem falsch gespeicherten Geburtsdatum hilft dir unser Support.' : 'Activa is available from your 16th birthday. Contact support if your saved date is incorrect.')
          : (language === 'de' ? 'Bitte bestätige vor der Nutzung dein Geburtsdatum.' : 'Please confirm your date of birth before continuing.')}</p>
        {!underAge && <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-2"><span>{language === 'de' ? 'Geburtsdatum' : 'Date of birth'}</span><Input type="date" required value={birthday} onChange={event => setBirthday(event.target.value)} /></label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={saving} className="w-full">{saving ? '…' : language === 'de' ? 'Weiter zu Activa' : 'Continue to Activa'}</Button>
        </form>}
        <div className="flex flex-wrap gap-4 text-sm"><Link href="/privacy">{language === 'de' ? 'Datenschutz' : 'Privacy'}</Link><a href="mailto:roetzbusiness@gmail.com">Support</a><button onClick={() => void signOut()}>{language === 'de' ? 'Abmelden' : 'Sign out'}</button></div>
      </section>
    </div>
  );
}

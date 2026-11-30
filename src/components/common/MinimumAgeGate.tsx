'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { signOut } from '@/lib/firebase/auth';
import { updateUserProfile } from '@/lib/firebase/firestore';
import { MINIMUM_AGE, ageFromBirthday, meetsMinimumAge } from '@/lib/minimum-age';
import { MinimumAgeScreen } from './MinimumAgeScreen';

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
    if (saving) return;
    setError('');
    if (!meetsMinimumAge(birthday)) { setError(language === 'de' ? 'Activa ist ab 16 Jahren verfügbar.' : 'Activa is available from age 16.'); return; }
    setSaving(true);
    try { await updateUserProfile(user.uid, { birthday, age: ageFromBirthday(birthday)! }); }
    catch { setError(language === 'de' ? 'Speichern fehlgeschlagen. Bitte versuche es erneut.' : 'Could not save. Please try again.'); }
    finally { setSaving(false); }
  };
  return (
    <MinimumAgeScreen language={language} underAge={underAge} birthday={birthday} saving={saving} error={error}
      onBirthdayChange={value => { setBirthday(value); setError(''); }} onSubmit={submit} onSignOut={() => void signOut()} />
  );
}

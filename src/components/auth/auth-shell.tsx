'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';

interface AuthShellProps {
  title: string;
  description?: string;
  language: 'de' | 'en';
  step?: number;
  children: ReactNode;
}

/** Shared presentation for sign-in, registration and account recovery. */
export function AuthShell({ title, description, language, step, children }: AuthShellProps) {
  const steps = language === 'de' ? ['Dein Konto', 'Passwort', 'Über dich'] : ['Your account', 'Password', 'About you'];

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(32px,env(safe-area-inset-top))] text-foreground sm:px-8 sm:py-12">
      <div className="mx-auto my-auto w-full max-w-[420px] py-3 sm:max-w-[460px]">
        <div className="mb-8 flex items-center gap-3 sm:mb-10">
          <Image src="/assets/logo-heart.png" width={40} height={40} alt="" className="h-10 w-10 object-contain" priority />
          <span className="text-2xl font-bold tracking-tight">activa<span className="text-primary">.</span></span>
        </div>
        <header className="mb-7 space-y-3">
          {step !== undefined && (
            <div className="space-y-3 pb-2" aria-label={`${language === 'de' ? 'Schritt' : 'Step'} ${step} ${language === 'de' ? 'von' : 'of'} 3`}>
              <ol className="flex gap-2">
                {steps.map((label, index) => (
                  <li key={label} aria-current={index + 1 === step ? 'step' : undefined} className="flex-1">
                    <span className={`mb-2 block h-1 rounded-full ${index + 1 <= step ? 'bg-primary' : 'bg-muted'}`} />
                    <span className={`text-xs ${index + 1 === step ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{label}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-3xl">{title}</h1>
          {description && <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>}
        </header>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}

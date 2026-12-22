import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const template = readFileSync(join(__dirname, '../src/registration-email.html'), 'utf8');

const emailText = {
  de: {
    subject: 'Bestätige deine E-Mail-Adresse für Activa',
    preheader: 'Bestätige deine E-Mail-Adresse, um dein Activa-Konto zu nutzen.',
    headline: 'Willkommen bei Activa.',
    intro: 'Bestätige deine E-Mail-Adresse, um deine Registrierung abzuschließen.',
    action: 'E-Mail-Adresse bestätigen',
    fallbackLead: 'Probleme mit dem Button?',
    fallbackAction: 'Bestätigungslink öffnen',
    safety: 'Falls du dich nicht bei Activa registriert hast, kannst du diese E-Mail ignorieren.',
  },
  en: {
    subject: 'Verify your email address for Activa',
    preheader: 'Verify your email address to use your Activa account.',
    headline: 'Welcome to Activa.',
    intro: 'Verify your email address to finish setting up your account.',
    action: 'Verify email address',
    fallbackLead: 'Having trouble with the button?',
    fallbackAction: 'Open verification link',
    safety: 'If you didn’t sign up for Activa, you can ignore this email.',
  },
};

const verificationHandlers = new Set([
  'https://activa-444220.firebaseapp.com/__/auth/action',
  'https://www.activa-app.com/auth/action',
]);

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => htmlEntities[character]);
}

export function renderRegistrationEmail(link: string, preferredLanguage: unknown) {
  const url = new URL(link);
  if (
    !verificationHandlers.has(`${url.origin}${url.pathname}`) ||
    url.username || url.password || url.searchParams.get('mode') !== 'verifyEmail' ||
    !url.searchParams.get('oobCode')
  ) {
    throw new Error('Unexpected verification link');
  }

  const locale = preferredLanguage === 'en' ? 'en' : 'de';
  const content = emailText[locale];
  const fields: Record<string, string> = { locale, ...content, verification_url: link };
  return {
    subject: content.subject,
    html: template.replace(/\{\{(\w+)\}\}/g, (_match, field: string) => escapeHtml(fields[field])),
    text: [content.headline, content.intro, link, content.safety].join('\n\n'),
  };
}

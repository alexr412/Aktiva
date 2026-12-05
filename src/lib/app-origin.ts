const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '');
const migratedOrigins = [
  'https://aktiva-six.vercel.app',
  'https://activa-444220.web.app',
  'https://activa-app.com',
];

// Retain explicit custom environments while migrating previous production origins.
export const ACTIVA_APP_URL =
  !configuredAppUrl || migratedOrigins.includes(configuredAppUrl)
    ? 'https://www.activa-app.com'
    : configuredAppUrl;

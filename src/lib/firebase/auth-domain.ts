const DEFAULT_AUTH_DOMAIN = 'activa-444220.firebaseapp.com';
const APP_HOSTS = new Set([
  'aktiva-six.vercel.app',
  'aktiva-git-codex-bremerhaven-pilot-alexr412s-projects.vercel.app',
  'activa-app.com',
  'www.activa-app.com',
]);

/** Keep Google's popup callback outside installed Activa apps' link scopes. */
export function resolveAuthDomain(configuredDomain?: string): string {
  if (configuredDomain && APP_HOSTS.has(configuredDomain)) return DEFAULT_AUTH_DOMAIN;
  return configuredDomain || DEFAULT_AUTH_DOMAIN;
}

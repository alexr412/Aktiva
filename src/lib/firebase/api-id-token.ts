import type { Auth } from 'firebase/auth';

type ApiAuth = Pick<Auth, 'authStateReady' | 'currentUser'>;

export class ApiSignInError extends Error {
  constructor(
    public readonly code: 'auth/unavailable' | 'auth/sign-in-required' | 'auth/timeout' | 'auth/session-changed' | 'auth/token-unavailable',
    message: string,
  ) {
    super(message);
    this.name = 'ApiSignInError';
  }
}

/** Wait for restored sign-in before reading a token; never fall back to an anonymous request. */
export async function requireApiIdToken(auth: ApiAuth | null): Promise<string> {
  if (!auth) {
    throw new ApiSignInError('auth/unavailable', 'Die Anmeldung ist momentan nicht verfügbar. Bitte lade die Seite erneut.');
  }

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutError = new ApiSignInError('auth/timeout', 'Die Anmeldung dauert zu lange. Bitte versuche es erneut.');

  try {
    return await Promise.race([
      (async () => {
        await auth.authStateReady();
        if (timedOut) throw timeoutError;

        const user = auth.currentUser;
        if (!user) {
          throw new ApiSignInError('auth/sign-in-required', 'Bitte melde dich an, um Orte zu laden.');
        }

        // Firebase reuses a valid token and refreshes it when necessary.
        // Token failures must reach the caller instead of sending an unauthenticated request.
        const token = await user.getIdToken();
        if (timedOut) throw timeoutError;
        if (auth.currentUser !== user) {
          throw new ApiSignInError('auth/session-changed', 'Deine Anmeldung hat sich geändert. Bitte versuche es erneut.');
        }
        if (!token.trim()) {
          throw new ApiSignInError('auth/token-unavailable', 'Deine Anmeldung konnte nicht bestätigt werden. Bitte melde dich erneut an.');
        }
        return token;
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(timeoutError);
        }, 15_000);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from './admin-server';

/** Public invite previews use their own endpoint; provider-backed APIs require a user. */
export async function verifyApiUser(req: NextRequest, auth = adminAuth): Promise<{ uid: string; errorResponse?: never } | { uid?: never; errorResponse: NextResponse }> {
  const header = req.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ') || !header.slice(7).trim()) {
    return { errorResponse: NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 }) };
  }
  if (!auth) return { errorResponse: NextResponse.json({ error: 'Authentication unavailable.' }, { status: 503 }) };
  try {
    const { uid } = await auth.verifyIdToken(header.slice(7).trim(), true);
    return { uid };
  } catch {
    return { errorResponse: NextResponse.json({ error: 'Invalid or expired sign-in.' }, { status: 401 }) };
  }
}

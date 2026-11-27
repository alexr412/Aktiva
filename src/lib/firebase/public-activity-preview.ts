type PreviewTimestamp = { toDate: () => Date; seconds: number };

export type PublicActivityPreview = {
  id: string;
  title: string;
  placeName: string;
  city: string;
  category: string;
  status: string;
  hostUsername?: string;
  hostPhotoURL?: string;
  activityDate: PreviewTimestamp | null;
  activityEndDate: PreviewTimestamp | null;
  isTimeFlexible: boolean;
  isDateFlexible: boolean;
  maxParticipants: number;
  participantCount: number;
};

export async function getPublicActivityPreview(activityId: string): Promise<PublicActivityPreview | null> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(activityId)) return null;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'activa-444220';
  try {
    const response = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/getPublicActivityPreview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { activityId } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const { result } = await response.json();
    if (!result || result.status !== 'active') return null;
    const timestamp = (value: string | null): PreviewTimestamp | null => value ? {
      toDate: () => new Date(value), seconds: Math.floor(new Date(value).getTime() / 1000),
    } : null;
    return { ...result, activityDate: timestamp(result.activityDate), activityEndDate: timestamp(result.activityEndDate) };
  } catch {
    return null;
  }
}

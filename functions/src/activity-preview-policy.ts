export function buildPublicActivityPreview(id: string, activity: Record<string, any>) {
  if (activity.status !== 'active' || activity.isPrivate === true || activity.visibility === 'private') return null;
  const text = (value: unknown, limit: number) => typeof value === 'string' ? value.slice(0, limit) : '';
  const date = (value: any): string | null => {
    if (!value) return null;
    const parsed = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  };
  return {
    id,
    title: text(activity.title, 100),
    placeName: text(activity.placeName, 100),
    city: text(activity.city, 80),
    category: text(activity.category, 80),
    status: 'active' as const,
    activityDate: date(activity.activityDate),
    activityEndDate: date(activity.activityEndDate),
    isTimeFlexible: activity.isTimeFlexible === true,
    isDateFlexible: activity.isDateFlexible === true,
    maxParticipants: Number.isInteger(activity.maxParticipants) ? Math.max(0, activity.maxParticipants) : 0,
    participantCount: Array.isArray(activity.participantIds) ? activity.participantIds.length : 0,
  };
}

import { classifyPlace, type FeedGroup } from './place-semantics';

export const DEFAULT_FEED_PATTERN: readonly FeedGroup[] = ['activity', 'activity', 'activity', 'outing', 'activity', 'activity', 'activity', 'food'];
export function shouldComposeDefaultFeed(scope: { sortBy: string; tabId?: string | null; categories?: readonly string[]; filters?: readonly string[]; hiddenQueries?: readonly string[]; search?: string; submittedSearch?: string }): boolean {
  return scope.sortBy === 'recommended' && !scope.tabId && !scope.categories?.length && !scope.filters?.length &&
    !scope.hiddenQueries?.length && !scope.search?.trim() && !scope.submittedSearch?.trim();
}
type Candidate = { id: string; categories?: unknown; relevanceScore?: number; isEditorialHighlight?: boolean; distance?: number };

/** Ordinary courts, club/school halls and playgrounds must not fill the leisure-venue quota. */
function discoveryGroup(categories: unknown): FeedGroup {
  const kind = classifyPlace(categories);
  return ['sport', 'stadium', 'basketball', 'tennis', 'soccer', 'playground'].includes(kind.subCategory) ? 'other' : kind.group;
}

/** Compose the entire result before pagination: six activities, one outing, one food venue per eight. */
export function composeDefaultFeed<T extends Candidate>(places: readonly T[]): T[] {
  const remaining = places.map((place, index) => ({ place, index, kind: classifyPlace(place.categories), group: discoveryGroup(place.categories) }));
  const used = new Map<string, number>();
  const output: T[] = [];
  let lastKind = '';
  const score = (place: T) => (Number.isFinite(place.relevanceScore) ? place.relevanceScore! : 0) + (place.isEditorialHighlight ? 8 : 0);
  while (remaining.length) {
    const wanted = DEFAULT_FEED_PATTERN[output.length % DEFAULT_FEED_PATTERN.length];
    const group = [wanted, 'activity', 'outing', 'food', 'other'].find(group => remaining.some(item => item.group === group));
    let candidates = remaining.filter(item => item.group === group);
    const bestScore = Math.max(...candidates.map(item => score(item.place)));
    // Variety should not repeatedly rescue a severely rejected venue just because its activity type is rare.
    candidates = candidates.filter(item => score(item.place) >= bestScore - Math.max(12, Math.abs(bestScore) * 0.35));
    const differentKind = candidates.filter(item => item.kind.subCategory !== lastKind);
    if (differentKind.length) candidates = differentKind;
    candidates.sort((a, b) => (used.get(a.kind.subCategory) || 0) - (used.get(b.kind.subCategory) || 0)
      || Number(!!b.place.isEditorialHighlight) - Number(!!a.place.isEditorialHighlight)
      || score(b.place) - score(a.place) || a.index - b.index);
    const next = candidates[0];
    output.push(next.place);
    lastKind = next.kind.subCategory;
    used.set(lastKind, (used.get(lastKind) || 0) + 1);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return output;
}

/** Raw user counts, not admin vote weights, determine a bounded community adjustment. */
export function getCommunityMultiplier(upvotes: number = 0, downvotes: number = 0): number {
  const up = Number.isFinite(upvotes) ? Math.max(0, upvotes) : 0;
  const down = Number.isFinite(downvotes) ? Math.max(0, downvotes) : 0;
  // Positive feedback can help by 20%; a strong, sufficiently supported rejection can lower a spot by 60%.
  const sentiment = (up - down) / (up + down + 5);
  return 1 + sentiment * (sentiment < 0 ? 0.6 : 0.2);
}

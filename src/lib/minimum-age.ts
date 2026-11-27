export const MINIMUM_AGE = 16;

export function normalizeBirthday(value: unknown): string | null {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') return normalizeBirthday((value as { toDate: () => Date }).toDate());
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  if (typeof value !== 'string') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(value);
  const legacy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!iso && !legacy) return null;
  const [year, month, day] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [Number(legacy![3]), Number(legacy![2]), Number(legacy![1])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function ageFromBirthday(value: unknown, now = new Date()): number | null {
  const birthday = normalizeBirthday(value);
  if (!birthday) return null;
  const [year, month, day] = birthday.split('-').map(Number);
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day)) age--;
  return age >= 0 && age <= 130 ? age : null;
}

export function meetsMinimumAge(value: unknown, now = new Date()): boolean {
  const age = ageFromBirthday(value, now);
  return age !== null && age >= MINIMUM_AGE;
}

/** API route only. The legacy deployment variable is read here during key migration. */
export function readGeoapifyServerKey(): string {
  return (process.env.GEOAPIFY_API_KEY || process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY || '').trim();
}

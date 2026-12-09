/** API routes only. Provider credentials must never use a public framework prefix. */
export function readGeoapifyServerKey(): string {
  return (process.env.GEOAPIFY_API_KEY || '').trim();
}

// Legacy URL builders route through the authenticated server gateway; no provider key is shipped to the browser.
export const GEOAPIFY_API_KEY = '';
export const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

export function getKycUpload(data: Record<string, any>, allowedBuckets: string[]) {
  if (typeof data.userId !== 'string' || !data.userId || data.userId.includes('/') || data.status !== 'pending') return null;
  try {
    const url = new URL(data.documentUrl);
    const parts = url.pathname.split('/');
    const bucket = decodeURIComponent(parts[3] || '');
    const objectPath = decodeURIComponent(parts[5] || '');
    const prefix = `kyc/${data.userId}/`;
    if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com' ||
        parts[1] !== 'v0' || parts[2] !== 'b' || parts[4] !== 'o' || parts.length !== 6 ||
        !allowedBuckets.includes(bucket) || !objectPath.startsWith(prefix) ||
        !/^identity_document\.(jpg|jpeg|png|webp|pdf)$/.test(objectPath.slice(prefix.length))) return null;
    return { bucket, objectPath };
  } catch {
    return null;
  }
}

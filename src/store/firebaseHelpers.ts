// Schema-synchronized helpers matching firebase-blueprint.json verbatim
const VALID_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export function toSafeFirestoreId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  if (cleaned.length > 0 && VALID_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return 'item';
}

export function sanitizeBlueprintText(
  raw: string | null | undefined,
  maxLength: number,
  fallback = ''
): string {
  const value = (raw || '').trim().slice(0, maxLength);
  return value.length > 0 ? value : fallback.slice(0, maxLength);
}

export function sanitizeBlueprintImage(
  raw: string | null | undefined,
  maxLength = 1024
): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength) return '';
  if (trimmed.startsWith('/api/proxy/image?')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, maxLength);
    }
  } catch {
    // Reject unsafe or malformed image URLs
  }
  return '';
}

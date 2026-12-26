export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function preloadImage(rawUrl: string): void {
  if (!rawUrl || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = rawUrl;
}

export function getPageSrc(rawSrc: string, attempt = 0): string {
  if (attempt <= 0) return rawSrc;
  const sep = rawSrc.includes('?') ? '&' : '?';
  return `${rawSrc}${sep}retry=${attempt}`;
}

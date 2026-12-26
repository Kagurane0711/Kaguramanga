import { useEffect } from 'react';

const DEFAULT_TITLE = 'Kagura Manga — Read Manga Online';

/**
 * Updates `document.title` for the active route and restores the default title on unmount.
 */
export function useDocumentTitle(title?: string | null): void {
  useEffect(() => {
    const clean = typeof title === 'string' ? title.trim() : '';
    document.title = clean ? `${clean} — Kagura Manga` : DEFAULT_TITLE;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [title]);
}

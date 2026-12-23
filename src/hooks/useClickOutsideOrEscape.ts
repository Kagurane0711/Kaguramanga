import { useEffect, useRef, type RefObject } from 'react';

interface UseClickOutsideOrEscapeOptions {
  /** Ref to the container element that counts as "inside". Omit for Escape-only dismissal. */
  containerRef?: RefObject<HTMLElement | null>;
  active: boolean;
  onClose: () => void;
}

/**
 * Dismisses a popover, dropdown, or modal when clicking outside `containerRef`
 * or pressing Escape while `active` is true.
 */
export function useClickOutsideOrEscape({
  containerRef,
  active,
  onClose,
}: UseClickOutsideOrEscapeOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef) return;
      const node = containerRef.current;
      if (node && !node.contains(event.target as Node)) {
        onCloseRef.current();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    if (containerRef) {
      document.addEventListener('mousedown', handlePointerDown);
    }
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      if (containerRef) {
        document.removeEventListener('mousedown', handlePointerDown);
      }
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, containerRef]);
}

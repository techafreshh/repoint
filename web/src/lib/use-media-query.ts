import { useSyncExternalStore } from 'react';

/**
 * Tracks one CSS media query. Rendering a single layout per breakpoint keeps
 * one row per link in the DOM (a CSS-only table/card switch would duplicate
 * every row, its ids and its controls).
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

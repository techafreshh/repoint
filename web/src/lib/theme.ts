import { useCallback, useState } from 'react';

const STORAGE_KEY = 'repoint-theme';
const META_COLORS = { light: '#FAFAFA', dark: '#0A0A0A' } as const;
type Theme = keyof typeof META_COLORS;

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[theme]);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the attribute still applies.
  }
}

/**
 * The theme attribute is set before first paint by /static/js/theme.js; this
 * hook only toggles it afterwards so the two never disagree.
 */
export function useTheme(): { theme: Theme; toggle(): void } {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    apply(next);
    setTheme(next);
  }, []);
  return { theme, toggle };
}

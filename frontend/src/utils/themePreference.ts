import { useSyncExternalStore } from 'react';
import type { ThemePreference } from '../types/user';

export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'theme';
const listeners = new Set<() => void>();

function notifyThemeListeners(): void {
  listeners.forEach((listener) => listener());
}

function prefersSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveThemeFromDOMOrStorage(): ResolvedTheme {
  if (typeof document !== 'undefined') {
    if (document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
  }
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (stored === 'dark') return 'dark';
    if (stored === 'light') return 'light';
  } catch {
    // Ignore restricted storage access
  }
  return prefersSystemDark() ? 'dark' : 'light';
}

function syncDocumentThemeClass(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  if (resolved === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

/**
 * Applies a theme preference ('light', 'dark', or 'system'), updates localStorage
 * and the root `.dark` class, and notifies all subscribed React components.
 */
export function applyThemePreference(preference: ThemePreference): ResolvedTheme {
  let resolved: ResolvedTheme;
  try {
    if (preference === 'dark') {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark');
      resolved = 'dark';
    } else if (preference === 'light') {
      localStorage.setItem(THEME_STORAGE_KEY, 'light');
      resolved = 'light';
    } else {
      localStorage.removeItem(THEME_STORAGE_KEY);
      resolved = prefersSystemDark() ? 'dark' : 'light';
    }
  } catch {
    resolved =
      preference === 'dark'
        ? 'dark'
        : preference === 'light'
          ? 'light'
          : prefersSystemDark()
            ? 'dark'
            : 'light';
  }

  syncDocumentThemeClass(resolved);
  notifyThemeListeners();
  return resolved;
}

function subscribeTheme(callback: () => void): () => void {
  listeners.add(callback);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      const next =
        event.newValue === 'dark'
          ? 'dark'
          : event.newValue === 'light'
            ? 'light'
            : prefersSystemDark()
              ? 'dark'
              : 'light';
      syncDocumentThemeClass(next);
      callback();
    }
  };

  let mediaQuery: MediaQueryList | null = null;
  const handleMediaChange = (event: MediaQueryListEvent) => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === 'dark' || stored === 'light') {
        return;
      }
    } catch {
      // Ignore storage errors
    }
    syncDocumentThemeClass(event.matches ? 'dark' : 'light');
    callback();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    if (typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleMediaChange);
      }
    }
  }

  return () => {
    listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
    if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
      mediaQuery.removeEventListener('change', handleMediaChange);
    }
  };
}

function getThemeSnapshot(): ResolvedTheme {
  return resolveThemeFromDOMOrStorage();
}

function getServerThemeSnapshot(): ResolvedTheme {
  return 'light';
}

/**
 * React 19.2 external store hook returning the active resolved theme ('light' | 'dark')
 * without any useEffect state synchronization.
 */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
}

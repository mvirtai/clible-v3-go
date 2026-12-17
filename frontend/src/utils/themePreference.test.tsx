import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { applyThemePreference, useResolvedTheme } from './themePreference';

function ThemeProbe() {
  const theme = useResolvedTheme();
  return <div data-testid="resolved-theme">{theme}</div>;
}

describe('themePreference', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    container = null;
    root = null;
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    vi.restoreAllMocks();
  });

  it('applies dark and light theme preferences and notifies useResolvedTheme subscribers', () => {
    act(() => {
      root = createRoot(container!);
      root.render(<ThemeProbe />);
    });

    expect(container?.textContent).toBe('light');

    act(() => {
      applyThemePreference('dark');
    });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(container?.textContent).toBe('dark');

    act(() => {
      applyThemePreference('light');
    });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
    expect(container?.textContent).toBe('light');
  });

  it('removes stored override and follows system media query when set to system', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList);

    localStorage.setItem('theme', 'light');
    act(() => {
      applyThemePreference('system');
    });

    expect(localStorage.getItem('theme')).toBeNull();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

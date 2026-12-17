import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { apiService } from './services/api';
import type { InstalledTranslation } from './types/bible';

describe('App initial user settings & avatar hydration', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const catalog: InstalledTranslation[] = [
    {
      id: 'fin-1992',
      name: 'Kirkkoraamattu 1992',
      language: 'fi',
      format: 'xml',
      sourceUrl: '',
      installedAt: '2026-01-01T00:00:00Z',
      isGlobal: true,
      installed: true,
    },
    {
      id: 'fin-biblia-33-38',
      name: 'Raamattu 1933/38',
      language: 'fi',
      format: 'xml',
      sourceUrl: '',
      installedAt: '2026-01-01T00:00:00Z',
      isGlobal: true,
      installed: true,
    },
    {
      id: 'web',
      name: 'World English Bible',
      language: 'en',
      format: 'xml',
      sourceUrl: '',
      installedAt: '2026-01-01T00:00:00Z',
      isGlobal: true,
      installed: true,
    },
  ];

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
    document.documentElement.classList.remove('dark');

    vi.spyOn(apiService, 'getTranslations').mockResolvedValue(catalog);
    vi.spyOn(apiService, 'getScopes').mockResolvedValue([]);
    vi.spyOn(apiService, 'getHistory').mockResolvedValue([]);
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

  it('renders chosen avatar icon and loads user defaultTranslationId on initial render without visiting settings', async () => {
    // Even if a stale guest translation existed in localStorage, authenticated default takes precedence on load
    localStorage.setItem('selectedTranslation', 'web');

    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-hydrated-1',
      email: 'valtteri@example.com',
      displayName: 'Valtteri',
      avatarId: 'dove',
      preferredLang: 'fi',
      aiLanguage: 'fi',
      themePreference: 'dark',
      defaultTranslationId: 'fin-biblia-33-38',
      liturgicalViewMode: 'tabs',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    // Header avatar shows chosen 'dove' icon immediately, never falling back to 'anchor'
    const header = container?.querySelector('header');
    const avatar = header?.querySelector('div[role="img"]');
    expect(avatar?.getAttribute('title')).toBe('Rauhankyyhky');
    expect(avatar?.getAttribute('title')).not.toBe('Toivon ankkuri');

    // Header translation selector automatically activates user's saved default translation
    const translationSelect = header?.querySelector('select') as HTMLSelectElement;
    expect(translationSelect).not.toBeNull();
    expect(translationSelect.value).toBe('fin-biblia-33-38');

    // Theme and liturgical view mode are hydrated on load
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('clible_liturgical_view_mode')).toBe('tabs');
  });

  it('falls back to managed language default when saved defaultTranslationId is unavailable', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-fallback-1',
      email: 'reader@example.com',
      displayName: 'Reader',
      avatarId: 'olive',
      preferredLang: 'fi',
      aiLanguage: 'fi',
      themePreference: 'light',
      defaultTranslationId: 'non-existent-translation',
      liturgicalViewMode: 'drawers',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const header = container?.querySelector('header');
    const translationSelect = header?.querySelector('select') as HTMLSelectElement;
    expect(translationSelect.value).toBe('fin-1992');
    expect(header?.querySelector('div[role="img"]')?.getAttribute('title')).toBe('Öljypuun oksa');
  });

  it('uses managed language fallback translation in guest mode', async () => {
    vi.spyOn(apiService, 'getMe').mockRejectedValue(new Error('Unauthorized'));

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const header = container?.querySelector('header');
    const translationSelect = header?.querySelector('select') as HTMLSelectElement;
    expect(translationSelect.value).toBe('fin-1992');
  });
});

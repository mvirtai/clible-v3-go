import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { UserSettingsView } from './UserSettingsView';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { apiService } from '../services/api';
import type { UserSettings } from '../types/user';

describe('UserSettingsView', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const mockSettings: UserSettings = {
    id: 'user-123',
    email: 'test@example.com',
    displayName: 'Test User',
    avatarId: 'initials',
    preferredLang: 'fi',
    aiLanguage: 'fi',
    themePreference: 'dark',
    defaultTranslationId: 'fin-1992',
    subscriptionTier: 'supporter',
    subscriptionStatus: 'active',
    isVerified: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);

    vi.spyOn(apiService, 'getUserSettings').mockResolvedValue(mockSettings);
    vi.spyOn(apiService, 'getTranslations').mockResolvedValue([
      {
        id: 'fin-1992',
        name: 'Finnish 1992',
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
    ]);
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
    vi.restoreAllMocks();
  });

  it('renders guest mode notice when user is unauthenticated', async () => {
    // AuthProvider defaults to guest/unauthenticated when /auth/me returns 401
    vi.spyOn(apiService, 'getMe').mockRejectedValue(new Error('Unauthorized'));

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <UserSettingsView />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const text = container?.textContent || '';
    expect(text).toContain('Käyttäjäasetukset ja profiili');
  });

  it('renders avatar picker and allows selecting theme avatar when authenticated', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <UserSettingsView />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    // Initially popover is closed
    expect(container?.querySelector('div[role="radiogroup"]')).toBeNull();

    // Click the avatar trigger button to open the popover
    const trigger = container?.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger.click();
    });

    // Verify avatar picker radios exist (1 monogram + 10 theme avatars = 11 buttons)
    const radioButtons = container?.querySelectorAll('div[role="radiogroup"] button[role="radio"]');
    expect(radioButtons?.length).toBe(11);

    // Initials should be checked initially
    expect(radioButtons?.[0]?.getAttribute('aria-checked')).toBe('true');

    // Click the second avatar (scroll)
    await act(async () => {
      (radioButtons?.[1] as HTMLButtonElement)?.click();
    });

    // Popover closes on selection
    expect(container?.querySelector('div[role="radiogroup"]')).toBeNull();
  });

  it('renders distinct select inputs for UI language and AI response language', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <UserSettingsView />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const uiLangSelect = container?.querySelector('select#lang-select') as HTMLSelectElement;
    expect(uiLangSelect).not.toBeNull();
    expect(uiLangSelect.name).toBe('preferredLang');

    const aiLangSelect = container?.querySelector('select#ai-lang-select') as HTMLSelectElement;
    expect(aiLangSelect).not.toBeNull();
    expect(aiLangSelect.name).toBe('aiLanguage');
    expect(aiLangSelect.options.length).toBe(3);
    const optionValues = Array.from(aiLangSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(['fi', 'en', 'auto']);
  });

  it('renders liturgical view mode select with drawers and tabs options', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <UserSettingsView />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const liturgicalModeSelect = container?.querySelector('select#liturgical-mode-select') as HTMLSelectElement;
    expect(liturgicalModeSelect).not.toBeNull();
    expect(liturgicalModeSelect.name).toBe('liturgicalViewMode');
    expect(liturgicalModeSelect.options.length).toBe(2);
    const optionValues = Array.from(liturgicalModeSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(['drawers', 'tabs']);
  });

  it('saves selected default translation and avatar and syncs updated settings to AuthContext', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-save-test',
      email: 'test@example.com',
      displayName: 'Test User',
      avatarId: 'initials',
      defaultTranslationId: 'fin-1992',
    });

    const updatedResponse: UserSettings = {
      ...mockSettings,
      id: 'user-save-test',
      avatarId: 'dove',
      defaultTranslationId: 'web',
      themePreference: 'light',
      preferredLang: 'en',
    };
    const updateSpy = vi
      .spyOn(apiService, 'updateUserSettings')
      .mockResolvedValue(updatedResponse);

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <MemoryRouter>
          <LanguageProvider>
            <AuthProvider>
              <UserSettingsView />
            </AuthProvider>
          </LanguageProvider>
        </MemoryRouter>
      );
    });

    const transSelect = container?.querySelector('select#trans-select') as HTMLSelectElement;
    expect(transSelect).not.toBeNull();
    expect(transSelect.value).toBe('fin-1992');
    expect(container?.textContent).toContain(
      'Ladataan automaattisesti kirjautuessa ja sovellukseen palattaessa.'
    );

    // Select 'web' as default translation, 'en' as UI lang, and 'light' as theme
    const langSelect = container?.querySelector('select#lang-select') as HTMLSelectElement;
    const themeSelect = container?.querySelector('select#theme-select') as HTMLSelectElement;

    // Pick 'dove' avatar (3rd radio button: initials=0, scroll=1, dove=2)
    const avatarTrigger = container?.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement;
    await act(async () => {
      avatarTrigger.click();
    });
    const radios = container?.querySelectorAll('div[role="radiogroup"] button[role="radio"]');
    await act(async () => {
      (radios?.[2] as HTMLButtonElement)?.click();
    });

    await act(async () => {
      transSelect.value = 'web';
      langSelect.value = 'en';
      themeSelect.value = 'light';
      const form = container?.querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        avatarId: 'dove',
        defaultTranslationId: 'web',
        preferredLang: 'en',
        themePreference: 'light',
      })
    );
    expect(localStorage.getItem('theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    // Language switched to English -> English description is now visible
    expect(container?.textContent).toContain(
      'Loaded automatically when you sign in or return to the app.'
    );
  });
});


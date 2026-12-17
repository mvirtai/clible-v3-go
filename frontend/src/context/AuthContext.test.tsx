import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { LanguageProvider, useLanguage } from './LanguageContext';
import { UserAvatar } from '../components/layout/UserAvatar';
import { apiService } from '../services/api';

function AuthStateProbe() {
  const { user, login, logout, updateUser } = useAuth();
  const { lang, aiLang } = useLanguage();

  return (
    <div>
      <span data-testid="user-email">{user?.email ?? 'guest'}</span>
      <span data-testid="user-avatar-id">{user?.avatarId ?? ''}</span>
      <span data-testid="user-default-trans">{user?.defaultTranslationId ?? ''}</span>
      <span data-testid="ui-lang">{lang}</span>
      <span data-testid="ai-lang">{aiLang}</span>
      <UserAvatar
        name={user?.displayName || user?.name}
        email={user?.email}
        avatarId={user?.avatarId}
        size="md"
      />
      <button
        type="button"
        data-testid="login-btn"
        onClick={() => void login('reader@example.com', 'Secret123!')}
      >
        login
      </button>
      <button
        type="button"
        data-testid="update-btn"
        onClick={() =>
          updateUser({
            avatarId: 'olive',
            defaultTranslationId: 'kjv',
            preferredLang: 'en',
            aiLanguage: 'auto',
            themePreference: 'dark',
            liturgicalViewMode: 'tabs',
          })
        }
      >
        update
      </button>
      <button type="button" data-testid="logout-btn" onClick={() => void logout()}>
        logout
      </button>
    </div>
  );
}

describe('AuthContext preference hydration', () => {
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

  it('hydrates avatar, default translation, language, theme, and liturgical view on initial session load', async () => {
    vi.spyOn(apiService, 'getMe').mockResolvedValue({
      id: 'user-1',
      email: 'reader@example.com',
      displayName: 'Grace',
      avatarId: 'dove',
      preferredLang: 'fi',
      aiLanguage: 'en',
      themePreference: 'dark',
      defaultTranslationId: 'fin-biblia-33-38',
      liturgicalViewMode: 'tabs',
    });

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <LanguageProvider>
          <AuthProvider>
            <AuthStateProbe />
          </AuthProvider>
        </LanguageProvider>
      );
    });

    expect(container?.querySelector('[data-testid="user-avatar-id"]')?.textContent).toBe('dove');
    expect(container?.querySelector('[data-testid="user-default-trans"]')?.textContent).toBe(
      'fin-biblia-33-38'
    );
    expect(container?.querySelector('[data-testid="ui-lang"]')?.textContent).toBe('fi');
    expect(container?.querySelector('[data-testid="ai-lang"]')?.textContent).toBe('en');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('clible_liturgical_view_mode')).toBe('tabs');

    const avatarImg = container?.querySelector('div[role="img"]');
    expect(avatarImg?.getAttribute('title')).toBe('Rauhankyyhky');
  });

  it('hydrates avatar and default translation immediately on login and syncs updateUser changes', async () => {
    vi.spyOn(apiService, 'getMe').mockRejectedValue(new Error('Unauthorized'));
    vi.spyOn(apiService, 'login').mockResolvedValue({
      id: 'user-2',
      email: 'reader@example.com',
      displayName: 'Ada',
      avatarId: 'quill',
      preferredLang: 'fi',
      aiLanguage: 'fi',
      themePreference: 'light',
      defaultTranslationId: 'fin-1992',
      liturgicalViewMode: 'drawers',
    });
    vi.spyOn(apiService, 'logout').mockResolvedValue(undefined);

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <LanguageProvider>
          <AuthProvider>
            <AuthStateProbe />
          </AuthProvider>
        </LanguageProvider>
      );
    });

    // Trigger login
    const loginBtn = container?.querySelector('[data-testid="login-btn"]') as HTMLButtonElement;
    await act(async () => {
      loginBtn.click();
    });

    expect(container?.querySelector('[data-testid="user-avatar-id"]')?.textContent).toBe('quill');
    expect(container?.querySelector('[data-testid="user-default-trans"]')?.textContent).toBe('fin-1992');
    expect(container?.querySelector('div[role="img"]')?.getAttribute('title')).toBe('Kirjoitussulka');

    // Trigger updateUser
    const updateBtn = container?.querySelector('[data-testid="update-btn"]') as HTMLButtonElement;
    await act(async () => {
      updateBtn.click();
    });

    expect(container?.querySelector('[data-testid="user-avatar-id"]')?.textContent).toBe('olive');
    expect(container?.querySelector('[data-testid="user-default-trans"]')?.textContent).toBe('kjv');
    expect(container?.querySelector('[data-testid="ui-lang"]')?.textContent).toBe('en');
    expect(container?.querySelector('[data-testid="ai-lang"]')?.textContent).toBe('auto');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('clible_liturgical_view_mode')).toBe('tabs');
    expect(container?.querySelector('div[role="img"]')?.getAttribute('title')).toBe('Olive Branch');

    // Trigger logout clears guest selectedTranslation too
    localStorage.setItem('selectedTranslation', 'kjv');
    const logoutBtn = container?.querySelector('[data-testid="logout-btn"]') as HTMLButtonElement;
    await act(async () => {
      logoutBtn.click();
    });
    expect(container?.querySelector('[data-testid="user-email"]')?.textContent).toBe('guest');
    expect(localStorage.getItem('selectedTranslation')).toBeNull();
  });
});

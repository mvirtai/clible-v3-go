import { createContext, use, useState, useEffect, type ReactNode } from 'react';
import { apiService } from '../services/api';
import { useLanguage } from './LanguageContext';
import { applyThemePreference } from '../utils/themePreference';
import type { User } from '../types/user';

export type { User };

/**
 * Authentication context value defining session state, guest status, and auth mutations.
 */
export interface AuthContextType {
  /** Currently authenticated user or null if in guest mode / unauthenticated. */
  user: User | null;
  /** True when browsing as an anonymous guest explorer. */
  isGuest: boolean;
  /** True while the initial session check is in flight. */
  loading: boolean;
  /** Authenticates user with email and password credentials. */
  login: (email: string, password: string) => Promise<void>;
  /** Registers a new user account with email and password credentials. */
  register: (email: string, password: string) => Promise<void>;
  /** Verifies user email via token or code and establishes authenticated session. */
  verifyEmail: (params: { email?: string; code?: string; token?: string }) => Promise<User>;
  /** Terminates the active user session and reverts to guest mode. */
  logout: () => Promise<void>;
  /** Activates guest exploration mode without requiring authentication. */
  enterGuestMode: () => void;
  /** Immediately applies local profile/preference updates to active session and synced stores. */
  updateUser: (updates: Partial<User>) => void;
  /** Re-fetches current user profile and preferences from /api/auth/me. */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Provides user authentication state, unified preference hydration, and session handlers
 * across the React component tree.
 * Built with React 19.2 idioms and optimized for React Compiler.
 *
 * @param props - React provider properties including child nodes.
 * @returns Context provider element wrapping child components.
 */
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { setLang, setAiLang } = useLanguage();

  const syncUserPreferences = (profile: Partial<User>) => {
    if (profile.preferredLang === 'fi' || profile.preferredLang === 'en') {
      setLang(profile.preferredLang);
    }
    if (profile.aiLanguage === 'fi' || profile.aiLanguage === 'en' || profile.aiLanguage === 'auto') {
      setAiLang(profile.aiLanguage);
    }
    if (
      profile.themePreference === 'system' ||
      profile.themePreference === 'light' ||
      profile.themePreference === 'dark'
    ) {
      applyThemePreference(profile.themePreference);
    }
    if (profile.liturgicalViewMode === 'drawers' || profile.liturgicalViewMode === 'tabs') {
      try {
        localStorage.setItem('clible_liturgical_view_mode', profile.liturgicalViewMode);
      } catch {
        // Ignore storage write errors in restricted environments
      }
    }
  };

  const hydrateAuthenticatedUser = (fetchedUser: User) => {
    setUser(fetchedUser);
    syncUserPreferences(fetchedUser);
  };

  // Check user session on mount and hydrate persisted profile & preferences
  useEffect(() => {
    let isMounted = true;
    const checkSession = async () => {
      try {
        const currentUser = await apiService.getMe();
        if (isMounted) {
          hydrateAuthenticatedUser(currentUser);
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          setUser(null);
          setLoading(false);
        }
      }
    };
    checkSession();
    return () => {
      isMounted = false;
    };
    // Mount-only session bootstrap; subsequent hydrations happen explicitly in auth mutations
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (email: string, password: string) => {
    const loggedUser = await apiService.login(email, password);
    hydrateAuthenticatedUser(loggedUser);
  };

  const register = async (email: string, password: string) => {
    await apiService.register(email, password);
  };

  const verifyEmail = async (params: { email?: string; code?: string; token?: string }): Promise<User> => {
    const verifiedUser = await apiService.verifyEmail(params);
    hydrateAuthenticatedUser(verifiedUser);
    return verifiedUser;
  };

  const logout = async () => {
    try {
      await apiService.logout();
    } catch {
      // Ignore network errors during client-side session termination
    }
    try {
      localStorage.removeItem('selectedTranslation');
    } catch {
      // Ignore storage errors
    }
    setUser(null);
  };

  const enterGuestMode = () => {
    setUser(null);
    setLoading(false);
  };

  const updateUser = (updates: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
    syncUserPreferences(updates);
  };

  const refreshUser = async () => {
    try {
      const currentUser = await apiService.getMe();
      hydrateAuthenticatedUser(currentUser);
    } catch {
      // Ignore network errors
    }
  };

  const isGuest = user === null;

  return (
    <AuthContext value={{ user, isGuest, loading, login, register, verifyEmail, logout, enterGuestMode, updateUser, refreshUser }}>
      {children}
    </AuthContext>
  );
};

/**
 * Custom hook to access authentication context state and session methods using React 19 use().
 *
 * @throws {Error} If invoked outside of an `<AuthProvider>`.
 * @returns The active authentication context.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextType => {
  const context = use(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};


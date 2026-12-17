export type ThemePreference = 'system' | 'light' | 'dark';
export type LiturgicalViewMode = 'drawers' | 'tabs';

/**
 * Authenticated user profile and hydrated preference fields returned by auth endpoints.
 */
export interface User {
  /** Unique user identifier. */
  id: string;
  /** Primary contact and login email address. */
  email: string;
  /** Optional human display name. */
  displayName?: string;
  name?: string;
  /** Chosen avatar identifier (e.g. 'initials' or theme SVG id). */
  avatarId?: string;
  /** Preferred UI language ('en' | 'fi'). */
  preferredLang?: 'en' | 'fi';
  /** Preferred AI response language ('fi' | 'en' | 'auto'). */
  aiLanguage?: 'fi' | 'en' | 'auto';
  /** Preferred application theme ('system' | 'light' | 'dark'). */
  themePreference?: ThemePreference;
  /** Default Bible translation ID loaded automatically on sign-in and reload. */
  defaultTranslationId?: string;
  /** Default liturgical calendar view mode ('drawers' | 'tabs'). */
  liturgicalViewMode?: LiturgicalViewMode;
  subscriptionTier?: 'free' | 'supporter' | 'pro';
  subscriptionStatus?: 'active' | 'cancelled' | 'canceled' | 'past_due' | 'incomplete';
  isVerified?: boolean;
}

/**
 * User account settings and UI/reading preferences.
 */
export interface UserSettings {
  id: string;
  email: string;
  displayName: string;
  avatarId: string;
  name?: string;
  preferredLang: 'en' | 'fi';
  aiLanguage: 'fi' | 'en' | 'auto';
  themePreference: ThemePreference;
  defaultTranslationId: string;
  liturgicalViewMode?: LiturgicalViewMode;
  subscriptionTier: 'free' | 'supporter' | 'pro';
  subscriptionStatus: 'active' | 'cancelled' | 'canceled' | 'past_due' | 'incomplete';
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Payload for updating user profile and preferences.
 */
export interface UpdateUserSettingsPayload {
  displayName: string;
  avatarId?: string;
  preferredLang: string;
  aiLanguage?: string;
  themePreference: string;
  defaultTranslationId: string;
  liturgicalViewMode?: LiturgicalViewMode;
}
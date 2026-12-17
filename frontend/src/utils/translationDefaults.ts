import type { InstalledTranslation } from '../types/bible';
import type { UILanguage } from './i18n';

/**
 * Priority list of preferred translations for each supported UI language.
 */
export const PREFERRED_TRANSLATIONS: Record<UILanguage, string[]> = {
  fi: ['fin-1992', 'fin-biblia-33-38', 'fin-1776', 'web', 'kjv'],
  en: ['web', 'kjv', 'fin-1992', 'fin-biblia-33-38', 'fin-1776'],
};

/**
 * Resolves the optimal default Bible translation from a list of active translations
 * based on the active UI language.
 *
 * @param activeTranslations - List of translations currently installed/active for the user
 * @param lang - Current UI language ('fi' or 'en')
 * @returns The best matching translation ID, or empty string if no translations are available
 */
export function getDefaultTranslationForLanguage(
  activeTranslations: InstalledTranslation[],
  lang: UILanguage
): string {
  if (!activeTranslations || activeTranslations.length === 0) {
    return '';
  }

  const preferred = PREFERRED_TRANSLATIONS[lang] || PREFERRED_TRANSLATIONS.fi;

  // 1. Look for preferred translations in order of priority
  for (const preferredId of preferred) {
    const found = activeTranslations.find((t) => t.id === preferredId);
    if (found) {
      return found.id;
    }
  }

  // 2. Look for any translation that matches the target language code
  const sameLang = activeTranslations.find((t) => t.language === lang);
  if (sameLang) {
    return sameLang.id;
  }

  // 3. Fallback to the first available active translation
  return activeTranslations[0].id;
}

export interface ResolveActiveTranslationParams {
  /** List of currently installed/active translations for the user or guest catalog. */
  activeTranslations: InstalledTranslation[];
  /** Current UI language ('fi' or 'en'). */
  lang: UILanguage;
  /** Manual translation override chosen in the active session (or guest localStorage). */
  sessionOverrideTranslation?: string;
  /** Persisted default translation preference for an authenticated user. */
  userDefaultTranslationId?: string;
  /** Whether the user is authenticated. */
  isAuthenticated: boolean;
}

/**
 * Resolves the active Bible translation for the workspace according to priority:
 * 1. Explicit manual selection made in the active session (if available in catalog).
 * 2. Authenticated user's persisted default translation preference (if available in catalog).
 * 3. Managed language-aware fallback from the installed catalog.
 * 4. Pre-catalog fallback before translations finish loading.
 */
export function resolveActiveTranslation({
  activeTranslations,
  lang,
  sessionOverrideTranslation,
  userDefaultTranslationId,
  isAuthenticated,
}: ResolveActiveTranslationParams): string {
  const hasCatalog = activeTranslations.length > 0;
  const isAvailable = (id?: string): id is string =>
    Boolean(id && (!hasCatalog || activeTranslations.some((t) => t.id === id)));

  // 1. Explicit manual override in the current session
  if (isAvailable(sessionOverrideTranslation)) {
    return sessionOverrideTranslation;
  }

  // 2. Authenticated user's saved default translation
  if (isAuthenticated && isAvailable(userDefaultTranslationId)) {
    return userDefaultTranslationId;
  }

  // 3. Managed fallback from installed catalog based on active UI language
  const defaultForLang = getDefaultTranslationForLanguage(activeTranslations, lang);
  if (defaultForLang) {
    return defaultForLang;
  }

  // 4. Final fallback while catalog is still empty/loading
  if (sessionOverrideTranslation) {
    return sessionOverrideTranslation;
  }
  if (isAuthenticated && userDefaultTranslationId) {
    return userDefaultTranslationId;
  }
  return lang === 'fi' ? 'fin-1992' : 'web';
}

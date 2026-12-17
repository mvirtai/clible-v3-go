import { describe, it, expect } from 'vitest';
import {
  getDefaultTranslationForLanguage,
  resolveActiveTranslation,
} from './translationDefaults';
import type { InstalledTranslation } from '../types/bible';

describe('getDefaultTranslationForLanguage', () => {
  const mockTranslations: InstalledTranslation[] = [
    {
      id: 'fin-1776', name: 'Biblia 1776', language: 'fi', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
      isGlobal: false
    },
    {
      id: 'fin-1992', name: 'Kirkkoraamattu 1992', language: 'fi', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
      isGlobal: false
    },
    {
      id: 'web', name: 'World English Bible', language: 'en', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
      isGlobal: false
    },
    {
      id: 'kjv', name: 'King James Version', language: 'en', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
      isGlobal: false
    },
  ];

  it('selects fin-1992 for fi language when fin-1992 is available even if fin-1776 is first in list', () => {
    const selected = getDefaultTranslationForLanguage(mockTranslations, 'fi');
    expect(selected).toBe('fin-1992');
  });

  it('selects web for en language when web is available', () => {
    const selected = getDefaultTranslationForLanguage(mockTranslations, 'en');
    expect(selected).toBe('web');
  });

  it('falls back to second priority if primary translation is missing', () => {
    const enWithoutWeb = mockTranslations.filter(t => t.id !== 'web');
    const selected = getDefaultTranslationForLanguage(enWithoutWeb, 'en');
    expect(selected).toBe('kjv');

    const fiWithout1992 = mockTranslations.filter(t => t.id !== 'fin-1992');
    const selectedFi = getDefaultTranslationForLanguage(fiWithout1992, 'fi');
    expect(selectedFi).toBe('fin-1776');
  });

  it('returns empty string if translations list is empty', () => {
    expect(getDefaultTranslationForLanguage([], 'fi')).toBe('');
    expect(getDefaultTranslationForLanguage([], 'en')).toBe('');
  });

  it('falls back to first available if no language matches', () => {
    const foreignOnly: InstalledTranslation[] = [
      {
        id: 'heb-leningrad', name: 'Hebrew', language: 'he', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
        isGlobal: false
      },
      {
        id: 'sblgnt', name: 'Greek', language: 'el', format: 'xml', sourceUrl: '', installedAt: '', installed: true,
        isGlobal: false
      },
    ];
    expect(getDefaultTranslationForLanguage(foreignOnly, 'fi')).toBe('heb-leningrad');
  });
});

describe('resolveActiveTranslation', () => {
  const activeTranslations: InstalledTranslation[] = [
    {
      id: 'fin-1992',
      name: 'Kirkkoraamattu 1992',
      language: 'fi',
      format: 'xml',
      sourceUrl: '',
      installedAt: '',
      installed: true,
      isGlobal: true,
    },
    {
      id: 'fin-biblia-33-38',
      name: 'Raamattu 1933/38',
      language: 'fi',
      format: 'xml',
      sourceUrl: '',
      installedAt: '',
      installed: true,
      isGlobal: true,
    },
    {
      id: 'web',
      name: 'World English Bible',
      language: 'en',
      format: 'xml',
      sourceUrl: '',
      installedAt: '',
      installed: true,
      isGlobal: true,
    },
    {
      id: 'kjv',
      name: 'King James Version',
      language: 'en',
      format: 'xml',
      sourceUrl: '',
      installedAt: '',
      installed: true,
      isGlobal: true,
    },
  ];

  it('uses authenticated user defaultTranslationId even when it differs from UI language', () => {
    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'fi',
        userDefaultTranslationId: 'kjv',
        isAuthenticated: true,
      })
    ).toBe('kjv');

    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'en',
        userDefaultTranslationId: 'fin-biblia-33-38',
        isAuthenticated: true,
      })
    ).toBe('fin-biblia-33-38');
  });

  it('falls back to language default when user defaultTranslationId is missing or unavailable', () => {
    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'fi',
        userDefaultTranslationId: 'removed-translation',
        isAuthenticated: true,
      })
    ).toBe('fin-1992');

    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'en',
        userDefaultTranslationId: '',
        isAuthenticated: true,
      })
    ).toBe('web');
  });

  it('prioritizes explicit session override over saved user default when available', () => {
    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'fi',
        sessionOverrideTranslation: 'web',
        userDefaultTranslationId: 'fin-biblia-33-38',
        isAuthenticated: true,
      })
    ).toBe('web');
  });

  it('ignores userDefaultTranslationId in guest mode and uses managed fallback', () => {
    expect(
      resolveActiveTranslation({
        activeTranslations,
        lang: 'fi',
        userDefaultTranslationId: 'kjv',
        isAuthenticated: false,
      })
    ).toBe('fin-1992');
  });

  it('uses userDefaultTranslationId while catalog is still loading', () => {
    expect(
      resolveActiveTranslation({
        activeTranslations: [],
        lang: 'fi',
        userDefaultTranslationId: 'fin-biblia-33-38',
        isAuthenticated: true,
      })
    ).toBe('fin-biblia-33-38');
  });
});

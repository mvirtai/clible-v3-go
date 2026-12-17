import { useState, useEffect, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppHeader } from './components/layout/AppHeader';
import { ViewModeTabs } from './components/layout/ViewModeTabs';
import { TranslationManager } from './components/translations/TranslationManager';
import { VerseReader } from './components/reader/VerseReader';
import { SearchHub, type SearchSubModule } from './components/search/SearchHub';
import { SearchHistory } from './components/search/SearchHistory';
import { LiturgicalViewSkeleton } from './views/LiturgicalViewSkeleton';
import type { StudyMethodTemplate } from './types/studyMethods';
import { STUDY_TEMPLATES } from './data/studyTemplates';
import { WorkspaceSidebar } from './components/layout/WorkspaceSidebar';
import { WorkspaceDrawer } from './components/layout/WorkspaceDrawer';
import { apiService } from './services/api';
import { useAuth } from './context/AuthContext';
import { useLanguage } from './context/LanguageContext';
import { BookOpen, Folder } from 'lucide-react';
import { APP_VERSION } from './utils/version';
import { resolveActiveTranslation } from './utils/translationDefaults';
import { applyThemePreference, useResolvedTheme } from './utils/themePreference';
import type { InstalledTranslation, TextStats, ComparisonResult } from './types/bible';
import type { SavedSearch, SavedAnalysis } from './types/workspace';
import type { SearchVerse } from './types/search';
import type { OriginalStudyResult } from './types/originalStudy';
import type { AiTextResponse } from './types/ai';
import type { AiSearchResponse, SemanticSearchSnapshot } from './types/aiSearch';
import type { Notebook, Cell } from './components/notebook/types';
import type { LiturgicalDay } from './types/liturgical';
import { useViewModeNavigation } from './hooks/useViewModeNavigation';
import {
  getGuestNotebooks,
  createGuestNotebook,
  updateGuestNotebook,
  saveGuestCells,
} from './utils/guestNotebookStorage';
import { liturgicalToISLA } from './utils/liturgicalIslaExport';

// Code-split heavy views to keep initial bundle light for Core Web Vitals (FCP / LCP)
const AnalyticsView = lazy(() =>
  import('./components/analytics/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const CompareView = lazy(() =>
  import('./components/compare/CompareView').then((m) => ({ default: m.CompareView }))
);
const OriginalStudyView = lazy(() =>
  import('./components/original/OriginalStudyView').then((m) => ({ default: m.OriginalStudyView }))
);
const NotebookCanvasView = lazy(() =>
  import('./components/notebook/NotebookCanvasView').then((m) => ({ default: m.NotebookCanvasView }))
);
const LiturgicalView = lazy(() =>
  import('./views/LiturgicalView').then((m) => ({ default: m.LiturgicalView }))
);
const ReadingPlansView = lazy(() =>
  import('./views/ReadingPlansView').then((m) => ({ default: m.ReadingPlansView }))
);

interface LoadedSearchState {
  query: string;
  translation: string;
  searchScope: 'all' | 'ot' | 'nt' | 'book';
  scopeValue: string;
  results: SearchVerse[];
}

interface LoadedStatsState {
  stats: TextStats;
  reference: string;
  translationId: string;
}

interface LoadedComparisonState {
  result: ComparisonResult;
  reference: string;
  translationA: string;
  translationB: string;
}

export function App() {
  const { user, loading: authLoading, logout } = useAuth();
  const navigate = useNavigate();
  const { lang, aiLang, strings } = useLanguage();

  const [sessionSelectedTranslation, setSessionSelectedTranslation] = useState<string>('');
  const [prevAuthUserId, setPrevAuthUserId] = useState<string | null>(user?.id ?? null);
  const [prevUserDefaultTranslation, setPrevUserDefaultTranslation] = useState<string>(
    user?.defaultTranslationId || ''
  );

  // Pure React 19 render-time reset when authentication identity or default translation setting changes
  const currentAuthUserId = user?.id ?? null;
  const currentUserDefaultTranslation = user?.defaultTranslationId || '';
  if (
    currentAuthUserId !== prevAuthUserId ||
    currentUserDefaultTranslation !== prevUserDefaultTranslation
  ) {
    setPrevAuthUserId(currentAuthUserId);
    setPrevUserDefaultTranslation(currentUserDefaultTranslation);
    setSessionSelectedTranslation('');
  }

  const [historyTrigger, setHistoryTrigger] = useState(false);
  const [translationTrigger, setTranslationTrigger] = useState(false);
  const [showManager, setShowManager] = useState(false);
  const [viewMode, setViewMode] = useViewModeNavigation();
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [installedTranslations, setInstalledTranslations] = useState<InstalledTranslation[]>([]);

  // Pure derived state: prioritize session override -> user saved default -> language fallback
  const activeTranslations = installedTranslations.filter((t) => t.installed);
  const guestStoredTranslation =
    !user && !authLoading ? localStorage.getItem('selectedTranslation') || '' : '';
  const selectedTranslation = resolveActiveTranslation({
    activeTranslations,
    lang,
    sessionOverrideTranslation: sessionSelectedTranslation || guestStoredTranslation,
    userDefaultTranslationId: user?.defaultTranslationId,
    isAuthenticated: Boolean(user),
  });
  const [activeReference, setActiveReference] = useState<string>(
    () => localStorage.getItem('activeReference') || ''
  );
  const theme = useResolvedTheme();

  // Workspace configurations
  const [activeScopeId, setActiveScopeId] = useState<string>(() => localStorage.getItem('activeScopeId') || '');
  const [workspaceTrigger, setWorkspaceTrigger] = useState(false);
  const [isMobileWorkspaceOpen, setIsMobileWorkspaceOpen] = useState(false);

  // Saved results states for quick loading
  const [loadedSearch, setLoadedSearch] = useState<LoadedSearchState | null>(null);
  const [loadedSemanticSearch, setLoadedSemanticSearch] =
    useState<SemanticSearchSnapshot | null>(null);
  const [searchTab, setSearchTab] = useState<SearchSubModule>('lexical');
  const [loadedStats, setLoadedStats] = useState<LoadedStatsState | null>(null);
  const [loadedComparison, setLoadedComparison] = useState<LoadedComparisonState | null>(null);
  const [loadedInsight, setLoadedInsight] = useState<AiTextResponse | null>(null);
  const [loadedTone, setLoadedTone] = useState<AiTextResponse | null>(null);
  const [loadedDeepDive, setLoadedDeepDive] = useState<string | null>(null);
  const [loadedInsightDeepDive, setLoadedInsightDeepDive] = useState<string | null>(null);
  const [loadedComparisonAi, setLoadedComparisonAi] = useState<AiTextResponse | null>(null);
  const [loadedComparisonDeepDive, setLoadedComparisonDeepDive] = useState<string | null>(null);

  // Update page title according to the active view and verse reference (SEO & browser tabs)
  useEffect(() => {
    let tabLabel = strings.tabReader;
    if (viewMode === 'search') tabLabel = strings.tabSearch;
    else if (viewMode === 'liturgical') tabLabel = strings.tabLiturgical;
    else if (viewMode === 'analytics') tabLabel = strings.tabAnalytics;
    else if (viewMode === 'compare') tabLabel = strings.tabCompare;
    else if (viewMode === 'original') tabLabel = strings.tabOriginal;
    else if (viewMode === 'notebooks') tabLabel = strings.tabNotebooks;

    if (activeReference && viewMode === 'reader') {
      document.title = `${activeReference} – Clible Workspace`;
    } else {
      document.title = `${tabLabel} – Clible Workspace`;
    }
  }, [viewMode, activeReference, strings]);

  // Fetch notebooks when switching to the view or returning from the editor to the list
  useEffect(() => {
    if (viewMode === 'notebooks') {
      if (!user) {
        void Promise.resolve().then(() => {
          setNotebooks(getGuestNotebooks());
        });
        return;
      }

      const fetchNotebooks = async () => {
        try {
          const res = await fetch('/api/notebooks');
          if (res.ok) {
            const data = await res.json();
            setNotebooks(data || []);
          }
        } catch (err) {
          console.error('fetching notebooks failed:', err);
        }
      };
      fetchNotebooks();
    }
  }, [viewMode, selectedNotebookId, user]);

  const handleCreateNotebook = async (
    template?: StudyMethodTemplate | null,
    customTitle?: string,
    references?: string[],
  ) => {
    const title =
      customTitle ||
      (template
        ? `${(strings as unknown as Record<string, string>)[template.nameKey] || template.id} (${new Date().toISOString().split('T')[0]})`
        : `${strings.notebookDefaultTitle} ${new Date().toISOString().split('T')[0]}`);

    const cellsToCreate: Partial<Cell>[] = template
      ? template.cells.map((c, idx) => {
          let content = c.defaultContent;
          if (idx === 0 && references && references.length > 0) {
            const islaCommands = references
              .map((ref) => `! @(${ref.trim()}).use(fin-1992)`)
              .join('\n\n');
            content = `## 📖 Scripture (Raamatunkohta)\n\n> Päivän lukukappaleet:\n\n${islaCommands}\n`;
          }
          return {
            id:
              typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `cell-${Date.now()}-${idx}`,
            type: 'markdown',
            content,
            position: idx,
          };
        })
      : [];

    if (!user) {
      const newNotebook = createGuestNotebook(title, lang);
      if (cellsToCreate.length > 0) {
        saveGuestCells(newNotebook.id, cellsToCreate as Cell[]);
        newNotebook.cells = cellsToCreate as Cell[];
        newNotebook.cellCounts = { markdown: cellsToCreate.length };
      }
      setNotebooks((prev) => [newNotebook, ...prev]);
      setSelectedNotebookId(newNotebook.id);
      setViewMode('notebooks');
      return;
    }

    try {
      const res = await fetch('/api/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          scopeId: activeScopeId || undefined,
        }),
      });
      if (res.ok) {
        const newNotebook: Notebook = await res.json();
        if (cellsToCreate.length > 0) {
          await fetch(`/api/notebooks/${newNotebook.id}/cells`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cellsToCreate),
          });
          newNotebook.cells = cellsToCreate as Cell[];
          newNotebook.cellCounts = { markdown: cellsToCreate.length };
        }
        setNotebooks((prev) => [newNotebook, ...prev]);
        setSelectedNotebookId(newNotebook.id);
        setViewMode('notebooks');
      }
    } catch (err) {
      console.error('Creating notebook failed:', err);
    }
  };

  const handleExportLiturgicalToNotebook = async (day: LiturgicalDay, customTitle?: string, customContent?: string) => {
    const title = customTitle || `${day.title || day.day_title || strings.tabLiturgical} (${day.date})`;
    const islaContent = customContent || liturgicalToISLA(day, lang);

    if (!user) {
      const newNotebook = createGuestNotebook(title, lang);
      const initialCell: Cell = {
        id: `guest-cell-${Date.now()}`,
        notebookId: newNotebook.id,
        type: 'markdown',
        content: islaContent,
        position: 0,
        resultJson: null,
      };
      saveGuestCells(newNotebook.id, [initialCell]);
      newNotebook.cells = [initialCell];
      newNotebook.cellCounts = { markdown: 1 };

      setNotebooks((prev) => [newNotebook, ...prev]);
      setSelectedNotebookId(newNotebook.id);
      setViewMode('notebooks');
      return;
    }

    try {
      const res = await fetch('/api/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          scopeId: activeScopeId || undefined,
        }),
      });

      if (res.ok) {
        const newNotebook: Notebook = await res.json();
        // Add initial cell containing generated ISLA content via PUT /api/notebooks/{id}/cells
        const initialCell: Cell = {
          id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `cell-${Date.now()}`,
          notebookId: newNotebook.id,
          type: 'markdown',
          content: islaContent,
          position: 0,
          resultJson: null,
        };

        const cellRes = await fetch(`/api/notebooks/${newNotebook.id}/cells`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([
            {
              id: initialCell.id,
              type: initialCell.type,
              content: initialCell.content,
              position: 0,
            },
          ]),
        });

        if (cellRes.ok) {
          newNotebook.cells = [initialCell];
          newNotebook.cellCounts = { markdown: 1 };
        }

        setNotebooks((prev) => [newNotebook, ...prev]);
        setSelectedNotebookId(newNotebook.id);
        setViewMode('notebooks');
      }
    } catch (err) {
      console.error('Exporting liturgical texts to notebook failed:', err);
    }
  };

  const handleResetNotebookSizes = async () => {
    setNotebooks((prev) =>
      prev.map((nb) => ({
        ...nb,
        colSpan: 12,
        colStart: undefined,
        rowStart: undefined,
        rowSpan: 5,
        colHeight: undefined,
      }))
    );

    if (!user) {
      notebooks.forEach((nb) => {
        updateGuestNotebook(nb.id, {
          colSpan: 12,
          colStart: undefined,
          rowStart: undefined,
          rowSpan: 5,
          colHeight: undefined,
        });
      });
      return;
    }

    try {
      await Promise.all(
        notebooks.map((nb) =>
          fetch(`/api/notebooks/${nb.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              colSpan: 12,
              colStart: null,
              rowStart: null,
              rowSpan: 5,
              colHeight: null,
            }),
          })
        )
      );
    } catch (err) {
      console.error('Resetting notebook sizes failed:', err);
    }
  };

  const handleSelectReference = (ref: string) => {
    setActiveReference(ref);
    setLoadedInsight(null);
    setLoadedInsightDeepDive(null);
    if (ref) {
      localStorage.setItem('activeReference', ref);
    } else {
      localStorage.removeItem('activeReference');
    }
  };

  const handleSelectTranslation = async (translation_id: string) => {
    setSessionSelectedTranslation(translation_id);
    if (translation_id) {
      if (!user) {
        localStorage.setItem('selectedTranslation', translation_id);
      }
      const tr = installedTranslations.find((t) => t.id === translation_id);
      if (tr && !tr.installed) {
        try {
          await apiService.linkTranslation(translation_id);
          setTranslationTrigger((p) => !p);
        } catch (err) {
          console.error('Failed to auto-link translation:', err);
        }
      }
    } else if (!user) {
      localStorage.removeItem('selectedTranslation');
    }
  };

  const handleScopeChanged = (id: string) => {
    setActiveScopeId(id);
    if (id) {
      localStorage.setItem('activeScopeId', id);
    } else {
      localStorage.removeItem('activeScopeId');
    }
  };

  const handleLoadSavedSearch = (s: SavedSearch) => {
    if (s.searchScope === 'reference') {
      handleSelectTranslation(s.translationId);
      setActiveReference(s.queryText);
      setViewMode('reader');
      setLoadedSearch(null);
      setLoadedSemanticSearch(null);
      return;
    }

    if (s.searchScope === 'semantic') {
      let data: AiSearchResponse | null = null;
      try {
        if (s.resultJson) {
          data = JSON.parse(s.resultJson);
        }
      } catch (err) {
        console.error('Failed to parse saved semantic search JSON', err);
      }
      if (data) {
        setLoadedSemanticSearch({
          query: s.queryText,
          translationId: s.translationId,
          data,
          savedSearchId: s.id,
          savedName: s.name,
        });
        setLoadedSearch(null);
        setSearchTab('semantic');
        handleSelectTranslation(s.translationId);
        setViewMode('search');
      }
      return;
    }

    let results = [];
    try {
      if (s.resultJson) {
        results = JSON.parse(s.resultJson);
      }
    } catch (err) {
      console.error('Failed to parse saved search results JSON', err);
    }
    const validScopes = ['all', 'ot', 'nt', 'book'] as const;
    const scope = validScopes.includes(s.searchScope as (typeof validScopes)[number])
      ? (s.searchScope as 'all' | 'ot' | 'nt' | 'book')
      : 'all';
    setLoadedSearch({
      query: s.queryText,
      translation: s.translationId,
      searchScope: s.searchScope as 'all' | 'ot' | 'nt' | 'book',
      scopeValue: scope,
      results: Array.isArray(results) ? results : [],
    });
    setLoadedSemanticSearch(null);
    setSearchTab('lexical');
    handleSelectTranslation(s.translationId);
    setViewMode('search');
  };

  const handleLoadSavedAnalysis = (a: SavedAnalysis) => {
    let result = null;
    try {
      if (a.resultJson) {
        result = JSON.parse(a.resultJson);
      }
    } catch (err) {
      console.error('Failed to parse saved analysis results JSON', err);
    }

    if (a.analysisType === 'single_stats') {
      setLoadedStats({
        stats: result.stats || result,
        reference: a.reference,
        translationId: a.translationId,
      });
      handleSelectTranslation(a.translationId);
      setViewMode('analytics');
      setLoadedTone(null);
    } else if (a.analysisType === 'comparison') {
      let params = { translationB: '' };
      try {
        if (a.paramsJson) {
          params = JSON.parse(a.paramsJson);
        }
      } catch (err) {
        console.error('Failed to parse paramsJson', err);
      }
      setLoadedComparison({
        result: result.result || result,
        reference: a.reference,
        translationA: a.translationId,
        translationB: params.translationB,
      });
      setLoadedComparisonAi(result.ai || null);
      setLoadedComparisonDeepDive(result.deepDive || null);
      setViewMode('compare');
    } else if (a.analysisType === 'insight') {
      setLoadedInsight(result.insight || result);
      setLoadedInsightDeepDive(result.deepDive || null);
      setActiveReference(a.reference);
      handleSelectTranslation(a.translationId);
      setViewMode('reader');
    } else if (a.analysisType === 'tone') {
      setLoadedTone(result.tone || result);
      setLoadedDeepDive(result.deepDive || null);
      setLoadedStats({
        stats: result.stats || null,
        reference: a.reference,
        translationId: a.translationId,
      });
      handleSelectTranslation(a.translationId);
      setViewMode('analytics');
    } else if (a.analysisType === 'original') {
      setOriginalResult(result.result || result);
      setOriginalDeepDive(result.deepDive || null);
      setActiveReference(a.reference);
      handleSelectTranslation(a.translationId);
      setViewMode('original');
    }
  };

  // Tekoäly-alkukieliopiskelun tilat ja handlerit
  const [originalResult, setOriginalResult] = useState<OriginalStudyResult | null>(null);
  const [originalLoading, setOriginalLoading] = useState(false);
  const [originalError, setOriginalError] = useState<string | null>(null);
  const [originalDeepDive, setOriginalDeepDive] = useState<string | null>(null);
  const [installingTranslationId, setInstallingTranslationId] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [installSuccess, setInstallSuccess] = useState<string | null>(null);

  const handleInstallOriginalTranslation = async (id: string) => {
    setInstallingTranslationId(id);
    setInstallError(null);
    setInstallSuccess(null);
    try {
      await apiService.linkTranslation(id);
      setInstallSuccess(strings.packageInstalledMsg.replace('{id}', id));
      setTranslationTrigger((prev) => !prev);
      setInstallingTranslationId(null);
    } catch (err) {
      const errorObj = err as Error;
      setInstallError(errorObj.message || 'Failed to install translation.');
      setInstallingTranslationId(null);
    }
  };

  /**
   * Coordinates AI-assisted original language deep dive analysis across Hebrew/Greek source text and user translations.
   *
   * Fetches the original language verses, aligns them with target comparative translations, and delegates
   * analysis to the AI insight service using the selected or UI language.
   *
   * @param ref - Target Bible passage reference (e.g. "JHN 3:16")
   * @param originalId - Identifier of original language text ('sblgnt' | 'heb-leningrad')
   * @param translationIds - Target translation IDs to align for comparative analysis
   * @param scope - Passage analysis scope granularity ('verse' | 'chapter' | 'book')
   */
  const handleStudyOriginalLanguage = async (
    ref: string,
    originalId: string,
    translationIds: string[],
    scope: 'verse' | 'chapter' | 'book'
  ) => {
    setOriginalLoading(true);
    setOriginalError(null);
    setOriginalResult(null);
    setOriginalDeepDive(null);
    try {
      const versesRes = await apiService.getVerses(ref, originalId);
      const verses = versesRes.verses;
      if (verses.length === 0) {
        setOriginalError(strings.errOriginalTextNotFound);
        setOriginalLoading(false);
        return;
      }
      const sourceText = verses.map((v: { text: string }) => v.text).join('\n');
      const sourceLanguage = originalId === 'greeksblgnt' ? 'grc' : 'he';

      const translations: Array<{ id: string; name: string; text: string }> = [];
      for (const tid of translationIds) {
        const trVersesRes = await apiService.getVerses(ref, tid);
        const trVerses = trVersesRes.verses;
        const trMeta = installedTranslations.find((t) => t.id === tid);
        translations.push({
          id: tid,
          name: trMeta?.name || tid,
          text: trVerses.map((v: { text: string }) => v.text).join('\n'),
        });
      }

      const selectedTranslationMeta = installedTranslations.find((t) => t.id === translationIds[0]);
      const outputLanguage =
        aiLang === 'auto'
          ? (selectedTranslationMeta?.language === 'fi' || selectedTranslationMeta?.language === 'en'
            ? selectedTranslationMeta.language
            : lang)
          : aiLang;

      const res = await apiService.getAiOriginalStudy({
        reference: ref,
        sourceText,
        sourceLanguage,
        outputLanguage,
        translations,
        scope,
      });
      setOriginalResult(res);
      setOriginalLoading(false);
    } catch (err) {
      const errorObj = err as Error;
      setOriginalError(errorObj.message || 'Original study failed.');
      setOriginalLoading(false);
    }
  };

  // Toggle light/dark theme through unified useSyncExternalStore theme store
  const toggleTheme = () => {
    applyThemePreference(theme === 'light' ? 'dark' : 'light');
  };

  /**
   * Fetches installed Bible translations catalog from the API when catalog updates or auth identity changes.
   */
  useEffect(() => {
    let isMounted = true;
    const loadTranslations = async () => {
      try {
        const list = await apiService.getTranslations();
        if (!isMounted) return;
        setInstalledTranslations(list);
      } catch (err) {
        if (isMounted) console.error('Failed to load translations list:', err);
      }
    };
    loadTranslations();
    return () => {
      isMounted = false;
    };
  }, [translationTrigger, user?.id]);

  const handleSearchFinished = () => setHistoryTrigger((p) => !p);
  const handleTranslationChanged = () => setTranslationTrigger((p) => !p);

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      {/* ── Top Header ── */}
      <AppHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        onSignOut={async () => {
          await logout();
          navigate('/login');
        }}
        showManager={showManager}
        onToggleManager={() => setShowManager(!showManager)}
        installedTranslations={installedTranslations}
        selectedTranslation={selectedTranslation}
        onSelectTranslation={handleSelectTranslation}
      />

      {/* ── Main Workspace ── */}
      <main className="max-w-5xl mx-auto px-2 sm:px-6 py-6 sm:py-12">
        {/* ── View Selection Tabs ── */}
        <ViewModeTabs
          viewMode={viewMode}
          onSelectViewMode={(mode) => setViewMode(mode)}
          onSelectNotebookId={setSelectedNotebookId}
        />

        {showManager && (
          <div className="mb-8 sm:mb-10 max-w-2xl mx-auto">
            <TranslationManager
              translations={installedTranslations}
              onTranslationChanged={handleTranslationChanged}
              onClose={() => setShowManager(false)}
            />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left: Active View Content */}
          <div className="lg:col-span-2 space-y-8">
            {viewMode === 'reader' && (
              selectedTranslation ? (
                <VerseReader
                  translation={selectedTranslation}
                  activeReference={activeReference}
                  activeScopeId={activeScopeId}
                  onWorkspaceUpdated={() => setWorkspaceTrigger((p) => !p)}
                  loadedSavedInsight={loadedInsight}
                  loadedSavedDeepDive={loadedInsightDeepDive}
                />
              ) : (
                <div className="py-24 text-center space-y-4" style={{ color: 'var(--muted)' }}>
                  <div
                    className="w-16 h-16 rounded-full mx-auto flex items-center justify-center"
                    style={{ background: 'var(--surface-2)', color: 'var(--accent)' }}
                  >
                    <BookOpen size={28} />
                  </div>
                  <p className="font-medium" style={{ color: 'var(--text)' }}>
                    {strings.noTranslationSelected}
                  </p>
                  <p className="text-sm">{strings.noTranslationHint}</p>
                  <button
                    onClick={() => setShowManager(true)}
                    className="mt-4 px-5 py-2 rounded-full text-sm font-medium transition-opacity hover:opacity-80 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    {strings.installTranslation}
                  </button>
                </div>
              )
            )}

            {viewMode === 'search' && (
              <div onClick={handleSearchFinished}>
                <SearchHub
                  key={searchTab}
                  translation={selectedTranslation}
                  onSelectVerse={(ref) => {
                    handleSelectReference(ref);
                    setViewMode('reader'); // Seamless transition: clicking a search result opens Reader!
                  }}
                  activeScopeId={activeScopeId}
                  onWorkspaceUpdated={() => setWorkspaceTrigger((p) => !p)}
                  initialTab={searchTab}
                  onTabChange={setSearchTab}
                  loadedSavedResults={loadedSearch}
                  loadedSemanticData={loadedSemanticSearch}
                  onSemanticSearchCompleted={setLoadedSemanticSearch}
                  onSemanticCurationCommitted={(data) => {
                    setLoadedSemanticSearch((current) =>
                      current ? { ...current, data } : current
                    );
                  }}
                  onClearLoadedResults={() => {
                    setLoadedSearch(null);
                    setLoadedSemanticSearch(null);
                  }}
                />
              </div>
            )}

            {viewMode === 'analytics' && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[var(--muted)] animate-pulse">
                    {strings.loadingLabel}
                  </div>
                }
              >
                <AnalyticsView
                  defaultTranslation={selectedTranslation}
                  activeReference={activeReference}
                  activeScopeId={activeScopeId}
                  onWorkspaceUpdated={() => setWorkspaceTrigger((p) => !p)}
                  loadedSavedStats={loadedStats}
                  loadedSavedTone={loadedTone}
                  loadedSavedDeepDive={loadedDeepDive}
                />
              </Suspense>
            )}

            {viewMode === 'compare' && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[var(--muted)] animate-pulse">
                    {strings.loadingLabel}
                  </div>
                }
              >
                <CompareView
                  installedTranslations={installedTranslations}
                  defaultTranslation={selectedTranslation}
                  activeReference={activeReference}
                  activeScopeId={activeScopeId}
                  onWorkspaceUpdated={() => setWorkspaceTrigger((p) => !p)}
                  loadedSavedComparison={loadedComparison}
                  loadedSavedAi={loadedComparisonAi}
                  loadedSavedDeepDive={loadedComparisonDeepDive}
                />
              </Suspense>
            )}

            {viewMode === 'original' && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[var(--muted)] animate-pulse">
                    {strings.loadingLabel}
                  </div>
                }
              >
                <OriginalStudyView
                  installedTranslations={installedTranslations}
                  activeTranslationId={selectedTranslation}
                  uiLanguage={lang}
                  installingTranslationId={installingTranslationId}
                  installError={installError}
                  installSuccess={installSuccess}
                  onInstallTranslation={handleInstallOriginalTranslation}
                  result={originalResult}
                  loading={originalLoading}
                  error={originalError}
                  defaultReference={activeReference}
                  onStudy={handleStudyOriginalLanguage}
                  onNextFocusPick={(it) => {
                    setActiveReference(it.label);
                  }}
                  deepDiveText={originalDeepDive}
                  onDeepDiveClose={() => setOriginalDeepDive(null)}
                  activeScopeId={activeScopeId}
                  onWorkspaceUpdated={() => setWorkspaceTrigger((prev) => !prev)}
                />
              </Suspense>
            )}

            {viewMode === 'notebooks' && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[var(--muted)] animate-pulse">
                    {strings.loadingNotebook}
                  </div>
                }
              >
                <NotebookCanvasView
                  notebooks={notebooks}
                  onNotebooksChange={setNotebooks}
                  selectedNotebookId={selectedNotebookId}
                  onSelectNotebook={setSelectedNotebookId}
                  selectedTranslation={selectedTranslation}
                  onSelectVerse={(ref) => {
                    handleSelectReference(ref);
                    setViewMode('reader');
                  }}
                  onCreateNotebook={handleCreateNotebook}
                  onResetNotebookSizes={handleResetNotebookSizes}
                  isGuest={!user}
                />
              </Suspense>
            )}

            {viewMode === 'liturgical' && (
              <Suspense fallback={<LiturgicalViewSkeleton />}>
                <LiturgicalView
                  onSelectVerse={(ref) => {
                    handleSelectReference(ref);
                    setViewMode('reader');
                  }}
                  onExportToNotebook={handleExportLiturgicalToNotebook}
                />
              </Suspense>
            )}

            {viewMode === 'plans' && (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-sm text-[var(--muted)] animate-pulse">
                    {strings.loadingLabel}
                  </div>
                }
              >
                <ReadingPlansView
                  onSelectVerse={(ref) => {
                    handleSelectReference(ref);
                    setViewMode('reader');
                  }}
                  onStudyInNotebook={(planTitle, references) => {
                    const soapTemplate = STUDY_TEMPLATES.find((t) => t.id === 'soap');
                    handleCreateNotebook(soapTemplate, planTitle, references);
                  }}
                />
              </Suspense>
            )}
          </div>

          {/* Right: Persistent Workspace Sidebar (Desktop only) */}
          <div className="hidden lg:block space-y-8">
            <WorkspaceSidebar
              activeScopeId={activeScopeId}
              onScopeChanged={handleScopeChanged}
              onLoadSavedSearch={handleLoadSavedSearch}
              onLoadSavedAnalysis={handleLoadSavedAnalysis}
              refreshTrigger={workspaceTrigger}
            />

            {viewMode === 'reader' && <SearchHistory triggerRefresh={historyTrigger} />}
          </div>

          {/* Mobile search history under reader content */}
          <div className="lg:hidden">
            {viewMode === 'reader' && <SearchHistory triggerRefresh={historyTrigger} />}
          </div>
        </div>
      </main>

      {/* ── Mobile Floating Workspace Button ── */}
      <button
        type="button"
        onClick={() => setIsMobileWorkspaceOpen(true)}
        aria-label={strings.workspacesTitle}
        className="fixed z-40 lg:hidden flex items-center gap-2 px-4 py-2.5 rounded-full shadow-xl btn-tactile btn-accent cursor-pointer border border-amber-400/30"
        style={{
          bottom: 'max(1.25rem, calc(var(--safe-bottom) + 0.75rem))',
          right: 'max(1.25rem, calc(var(--safe-right) + 0.75rem))',
        }}
      >
        <Folder size={16} />
        <span className="text-xs font-semibold tracking-wide">{strings.workspacesTitle}</span>
      </button>

      {/* ── Mobile Workspace Drawer ── */}
      <WorkspaceDrawer
        isOpen={isMobileWorkspaceOpen}
        onClose={() => setIsMobileWorkspaceOpen(false)}
        activeScopeId={activeScopeId}
        onScopeChanged={handleScopeChanged}
        onLoadSavedSearch={handleLoadSavedSearch}
        onLoadSavedAnalysis={handleLoadSavedAnalysis}
        refreshTrigger={workspaceTrigger}
      />

      {/* ── Footer ── */}
      <footer
        className="mt-16 py-6 text-center text-xs border-t"
        style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
      >
        <p className="flex flex-wrap items-center justify-center gap-2">
          <span>Clible v{APP_VERSION}</span>
          <span>&bull;</span>
          <a
            href="https://mvirtai.github.io/clible-v3-go/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline inline-flex items-center gap-1.5 transition-colors cursor-pointer font-medium"
            style={{ color: 'var(--accent)' }}
          >
            <BookOpen className="w-3.5 h-3.5 inline-block opacity-80" />
            {strings.documentationLabel}
          </a>
          <span>&bull;</span>
          <span>SQLite FTS5 / Vector Engine</span>
        </p>
      </footer>
    </div>
  );
}

export default App;

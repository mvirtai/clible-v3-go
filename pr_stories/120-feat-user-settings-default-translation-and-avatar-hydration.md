# PR Story: User Settings Hydration, Default Translation Auto-Loading & Avatar Initial-Load Fix (MVI-116)

## Business Context

Signed-in Clible users experienced two closely related profile and preference inconsistencies:

1. **Avatar Initial-Load Fallback Bug:** Immediately after logging in (`POST /api/auth/login`), the header displayed a deterministic fallback icon (such as the anchor icon derived from hashing the user's email) instead of the user's selected thematic avatar or display-name monogram until they visited `UserSettingsView` and saved settings.
2. **Unused Default Translation Preference & Fragmented Hydration:** Although `default_translation_id` already existed in the database schema (migrations `017`–`019`) and `UserSettingsView`, `App.tsx` never read `user.defaultTranslationId`, overrode cross-language choices when `selectedMeta.language !== lang`, and `UserSettingsView` only synced `displayName` and `avatarId` back to `AuthContext` while partially mutating DOM classes without persisting `'system'` theme resets.

This PR unifies backend user projections and frontend React 19.2 preference hydration across sign-in, session restore, and settings updates, resolves the avatar initial-load bug, and automatically activates the user's persisted default Bible translation with managed fallbacks.

---

## Architectural & Process Flows

### 1. Unified Auth & Preference Hydration Sequence

Both authentication endpoints (`POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/verify-email`) and settings mutations (`PUT /api/user/settings`) now return an identical 14-field profile/preference payload and feed a single `AuthContext` hydration path.

```mermaid
sequenceDiagram
    participant User as "User / Browser"
    participant App as "App & AppHeader"
    participant Auth as "AuthContext"
    participant Stores as "LanguageContext & ThemeStore"
    participant API as "Go API (Auth / Settings)"
    participant Repo as "UserRepository (PG / SQLite)"

    User->>App: "Open app or submit login"
    Auth->>API: "GET /api/auth/me or POST /api/auth/login"
    API->>Repo: "GetByID / GetByEmail (unified userProfileColumns)"
    Repo-->>API: "Full User (avatarId, defaultTranslationId, lang, theme, liturgical)"
    API-->>Auth: "200 OK (Cache-Control: no-store)"
    Auth->>Stores: "Sync lang, aiLang, themePreference, liturgicalViewMode"
    Auth-->>App: "Hydrated user state"
    App-->>User: "Immediate chosen avatar + resolved defaultTranslationId"
```

### 2. Active Bible Translation Resolution Pipeline

Active translation resolution is computed as pure derived state during render in `resolveActiveTranslation`, eliminating `useEffect` state synchronization.

```mermaid
graph TD
    A["Render App (activeTranslations, lang, user, sessionOverride)"] --> B{"Session override available?"}
    B -->|Yes| C["Use sessionOverrideTranslation"]
    B -->|No| D{"Authenticated & user.defaultTranslationId available?"}
    D -->|Yes| E["Use user.defaultTranslationId"]
    D -->|No| F["getDefaultTranslationForLanguage(activeTranslations, lang)"]
    F --> G{"Catalog loaded?"}
    G -->|Yes| H["Managed language-priority fallback"]
    G -->|No| I["Pre-catalog fallback (user default or fi/en default)"]
```

---

## Architectural & UX Changes

### 1. Backend Repository & API Alignment

- **Unified User Projection (`backend/internal/db/user_repo.go`):** Introduced a shared `userProfileColumns` projection and `scanUserWithPassword` helper with standard SQL `COALESCE`/`NULLIF` defaults (compatible with both PostgreSQL and in-memory SQLite tests). `GetByEmail`, `GetByID`, and `GetSettings` now return identical profile and preference columns, fixing the missing `avatar_id`, `display_name`, `default_translation_id`, and `liturgical_view_mode` fields on login and session restore.
- **Model & Handler Hardening (`backend/internal/models/user_settings.go`, `backend/internal/api/user_settings_handler.go`, `backend/internal/api/auth_handler.go`):** Aligned `models.UserSettings` JSON tags (`displayName`, `preferredLang`) with `db.User` and frontend TypeScript contracts; trimmed and length-validated `defaultTranslationId` (max 64 characters); handled `GetSettings` reload errors explicitly after updates; added `Cache-Control: no-store` on `/api/auth/login`, `/api/auth/me`, and `/api/user/settings`.

### 2. React 19.2 Frontend Hydration & Theme External Store

- **External Theme Store (`frontend/src/utils/themePreference.ts`):** Added a `useSyncExternalStore`-backed `useResolvedTheme()` hook and `applyThemePreference()` helper supporting `'light'`, `'dark'`, and `'system'` (removing stale `localStorage['theme']` overrides and reacting to `prefers-color-scheme` media changes and cross-tab `storage` events with zero `useEffect`).
- **Centralized Auth Hydration (`frontend/src/context/AuthContext.tsx`, `frontend/src/types/user.ts`, `frontend/src/services/api.ts`):** Expanded the `User` contract with all preference fields and centralized hydration inside `AuthProvider` (`hydrateAuthenticatedUser` and `updateUser`), keeping `LanguageContext`, `themePreference`, and `clible_liturgical_view_mode` synchronized on mount, login, email verification, refresh, and settings save.
- **Pure Derived Default Translation (`frontend/src/utils/translationDefaults.ts`, `frontend/src/App.tsx`, `frontend/src/components/reader/VerseReader.tsx`):** Added `resolveActiveTranslation()` so authenticated users automatically load their persisted `defaultTranslationId` on sign-in and reload (even across UI languages), while gracefully falling back when unset, unavailable, or in guest mode. `App.tsx` resets temporary session overrides during render when `user.id` or `user.defaultTranslationId` changes, refreshes installed translations when `user.id` changes, and `VerseReader.tsx` reloads active passages when `translation` updates after auth hydration.
- **Settings Cache Isolation & i18n (`frontend/src/views/UserSettingsView.tsx`, `frontend/src/utils/i18n.ts`):** Keyed the React 19 `use()` settings resource cache by `userId`, keyed the preference form grid so uncontrolled `<select>` values stay synced after save, routed all post-save preference syncs through `updateUser`, and rendered localized `fi`/`en` helper copy (`defaultTranslationDesc`) beneath the default translation selector.

---

## Improvement Metrics & Key Figures

* **Backend Statement Coverage:** `77.8%` overall across `./internal/...` (`internal/api`: `76.1%`, `internal/db`: `73.2%`, `internal/services`: `78.8%`, `auth_handler.Me`: `100.0%`).
* **Frontend Automated Suite:** `71 / 71` test files passing (`489 / 489` tests), adding dedicated unit and integration coverage for `resolveActiveTranslation`, `themePreference`, `AuthContext`, `UserSettingsView`, `VerseReader`, and `App` initial hydration.
* **React 19.2 Compliance:** Zero new `useEffect` hooks added for state synchronization; theme state migrated from `useState` in `App.tsx` to `useSyncExternalStore`, and active translation resolution kept 100% pure derived state.

---

## Security & Compliance

* **Cache Prevention on Authenticated User Data:** Added `Cache-Control: no-store` to `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/user/settings`, and `PUT /api/user/settings` to prevent intermediary or browser caching of session profile payloads.
* **Parameterized SQL & Input Bounds:** All repository queries remain strictly parameterized (`$1`–`$9`). `defaultTranslationId` is trimmed and bounded to `<= 64` characters matching `VARCHAR(64)`.
* **Explicit Error Handling:** Replaced unchecked `_` error discard on post-update `GetSettings` reload in `UpdateSettings` with structured logging and a `500` JSON response.

---

## Files Changed

| File | Change Summary |
|------|----------------|
| `VERSION`, `backend/internal/version/version.go`, `frontend/package.json`, `frontend/src/utils/version.ts` | Semantic minor version bump (`3.17.0` -> `3.18.0`) |
| `backend/internal/db/user_repo.go` | Unified `userProfileColumns` projection across `GetByEmail`, `GetByID`, and `GetSettings`; fixed error message typo |
| `backend/internal/db/user_repo_test.go` | Verified `GetByEmail` and `GetByID` return full hydrated preferences matching `GetSettings` |
| `backend/internal/models/user_settings.go` | Aligned `UserSettings` JSON tags (`displayName`, `preferredLang`) with API responses |
| `backend/internal/api/user_settings_handler.go` | Trimmed and bounded `defaultTranslationId`, handled reload errors, added `Cache-Control: no-store` |
| `backend/internal/api/user_settings_handler_test.go` | Added validation, trimming, and `Cache-Control` test coverage |
| `backend/internal/api/auth_handler.go` | Added `Cache-Control: no-store` on `Login` and `Me` responses |
| `backend/internal/api/auth_handler_test.go` | Verified hydrated `avatarId`, `defaultTranslationId`, and preferences in `Login` and `Me` responses |
| `frontend/src/types/user.ts` | Added shared `User`, `ThemePreference`, and `LiturgicalViewMode` types |
| `frontend/src/services/api.ts` | Typed auth responses with shared `User` interface |
| `frontend/src/utils/themePreference.ts` | Added `useSyncExternalStore` theme store supporting `light`, `dark`, and `system` |
| `frontend/src/utils/themePreference.test.tsx` | Added unit tests for `applyThemePreference` and `useResolvedTheme` |
| `frontend/src/utils/translationDefaults.ts` | Added `resolveActiveTranslation` with user default and fallback priority |
| `frontend/src/utils/translationDefaults.test.ts` | Added unit tests covering authenticated defaults, unavailable fallbacks, session overrides, and guest mode |
| `frontend/src/context/AuthContext.tsx` | Unified preference hydration across mount, login, verifyEmail, refresh, and `updateUser` |
| `frontend/src/context/AuthContext.test.tsx` | Added tests for initial session hydration, login hydration, avatar rendering, `updateUser`, and logout |
| `frontend/src/views/UserSettingsView.tsx` | Keyed Suspense cache by `userId`, synced all updated settings via `updateUser`, rendered `defaultTranslationDesc` |
| `frontend/src/views/UserSettingsView.test.tsx` | Added test covering default translation & avatar save, AuthContext sync, and bilingual descriptions |
| `frontend/src/App.tsx` | Wired `resolveActiveTranslation`, `useResolvedTheme`, render-time override reset, and auth-aware catalog refresh |
| `frontend/src/App.test.tsx` | Added integration tests verifying initial avatar render, automatic default translation loading, fallback, and guest mode |
| `frontend/src/components/reader/VerseReader.tsx` | Added render-time `translation` change reload for active passages |
| `frontend/src/components/reader/VerseReader.test.tsx` | Added test verifying passage re-fetch when `translation` updates after auth hydration |
| `frontend/src/utils/i18n.ts` | Refined bilingual `fi`/`en` `defaultTranslationDesc` copy |
| `kanban/todos.md` | Recorded completed MVI-116 task under Done |
| `pr_stories/120-feat-user-settings-default-translation-and-avatar-hydration.md` | Added PR story documenting root causes, architecture, and verified test results |

---

## Testing Strategy

### Automated Test Results

#### Backend (Go Test Suite & Linter)

* **Linter & Mod Hygiene:** `go mod tidy`, `go mod verify`, and `golangci-lint run ./...` passed with zero issues.
* **Coverage (`.cov/backend/coverage.txt`):** `77.8%` total statements (`internal/api`: `76.1%`, `internal/db`: `73.2%`, `internal/services`: `78.8%`).
* **Race Detector:** `go test -race ./internal/db ./internal/api ./internal/services` verified thread safety with zero race conditions.

#### Frontend (TypeScript, ESLint, Vitest & Production Build)

* **TypeScript & ESLint:** `pnpm exec tsc -b` and `pnpm run lint` passed with zero errors or warnings.
* **Vitest Suite:** `71 / 71` test files passed (`489 / 489` tests), including `App.test.tsx`, `AuthContext.test.tsx`, `UserSettingsView.test.tsx`, `translationDefaults.test.ts`, `themePreference.test.tsx`, and `VerseReader.test.tsx`.
* **Production Build:** `pnpm run build` (`tsc -b && vite build`) succeeded cleanly (`2837 modules transformed`).

### Verification Notes

* All verification above was executed through automated backend Go tests (including `-race`), frontend Vitest integration/unit tests, static typechecking, linters, and production bundling (`task check` and `task frontend:build`). No live browser manual session was executed in this headless worker environment.

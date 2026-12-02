import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Cloud,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Link2,
  MessageSquarePlus,
  Moon,
  RefreshCw,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Tv,
  Unlink,
  Upload,
  Zap,
} from "lucide-react";
import { ANIME_THEME_SPECS, AppearanceCustomizerPanel } from "../features/hito5";
import type {
  AnimePreferencesPayload,
  InitialAppState,
  IntegrationsOverviewDto,
  OAuthStartResultDto,
  PortableBackupImportResultDto,
  ThemeMode,
  UiLanguage,
  UpdateCheckResultDto,
} from "../types/mangora";
import { GENRE_OPTIONS, getTranslations } from "../lib/i18n";
import { shareOrDownloadBackupJson } from "../lib/mobilePlatform";
import {
  checkMangoraUpdates,
  completeOAuthCallback,
  connectGoogleDrive,
  connectLocalCloudFolder,
  connectMyAnimeList,
  defaultBrowserIntegrationsOverview,
  disconnectAnilist,
  disconnectCloud,
  disconnectMyAnimeList,
  exportLibraryBackupFile,
  exportLibraryBackupJson,
  getIntegrationsOverview,
  importLibraryBackupJson,
  isTauriRuntime,
  runCloudSyncNow,
  saveAnilistCredentials,
  subscribeOAuthCompleted,
  syncMyAnimeListNow,
} from "../lib/tauri";

const settingsSections = [
  { id: "appearance", icon: SlidersHorizontal },
  { id: "catalog", icon: BookOpen },
  { id: "cloud", icon: Cloud },
  { id: "trackers", icon: Link2 },
  { id: "storage", icon: FolderOpen },
  { id: "app", icon: Settings2 },
] as const;

type SettingsSection = (typeof settingsSections)[number]["id"];

interface SettingsViewProps {
  appState: InitialAppState;
  overview: IntegrationsOverviewDto | null;
  focusGenres: boolean;
  isSaving: boolean;
  onChangeLanguage: (lang: UiLanguage) => Promise<void>;
  onChangeTheme: (mode: ThemeMode) => Promise<void>;
  onChangeProvider: (provider: string) => Promise<void>;
  onUpdateAnimePrefs?: (payload: AnimePreferencesPayload) => Promise<void>;
  onSaveGenres: (genres: string[]) => Promise<void>;
  onRelaunchTour: () => void;
  onOpenDataFolder: () => Promise<void>;
  onOpenExternal: (url: string) => Promise<void>;
  onOpenFeedback: () => void;
  onOpenMangaTui: () => Promise<void>;
  onOverviewChanged: (overview: IntegrationsOverviewDto, updatedState?: InitialAppState) => void;
  onBackupImported?: (res: PortableBackupImportResultDto) => void;
  onNotify: (message: string) => void;
}

export function SettingsView({
  appState,
  overview,
  focusGenres,
  isSaving,
  onChangeLanguage,
  onChangeTheme,
  onChangeProvider,
  onUpdateAnimePrefs,
  onSaveGenres,
  onRelaunchTour,
  onOpenDataFolder,
  onOpenExternal,
  onOpenFeedback,
  onOpenMangaTui,
  onOverviewChanged,
  onBackupImported,
  onNotify,
}: SettingsViewProps) {
  const t = getTranslations(appState.uiLanguage);
  const desktop = isTauriRuntime();
  const settingsRoot = useRef<HTMLDivElement>(null);
  const genresHeading = useRef<HTMLHeadingElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const [section, setSection] = useState<SettingsSection>(focusGenres ? "catalog" : "appearance");
  const [draftGenres, setDraftGenres] = useState<string[]>(appState.favoriteGenres);
  const [backupBusy, setBackupBusy] = useState(false);

  // Cloud & OAuth state
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMode, setCloudMode] = useState<"libraryOnly" | "fullSync">("libraryOnly");
  const [showCloudAdvanced, setShowCloudAdvanced] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [manualFolderPath, setManualFolderPath] = useState("");

  // Trackers state
  const [anilistClientId, setAnilistClientId] = useState("");
  const [anilistToken, setAnilistToken] = useState("");
  const [anilistBusy, setAnilistBusy] = useState(false);
  const [malBusy, setMalBusy] = useState(false);
  const [showMalAdvanced, setShowMalAdvanced] = useState(false);
  const [malClientId, setMalClientId] = useState("");
  const [malClientSecret, setMalClientSecret] = useState("");

  // Deep-link OAuth pending state (for mobile / manual code completion)
  const [pendingOAuth, setPendingOAuth] = useState<OAuthStartResultDto | null>(null);
  const [oauthCallbackInput, setOauthCallbackInput] = useState("");

  // Updates check state
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResultDto | null>(null);

  // Action error banner within Settings
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setDraftGenres(appState.favoriteGenres);
  }, [appState.favoriteGenres]);

  useEffect(() => {
    if (focusGenres) {
      setSection("catalog");
    }
  }, [focusGenres]);

  useEffect(() => {
    if (focusGenres && section === "catalog") {
      genresHeading.current?.scrollIntoView({ block: "start" });
      genresHeading.current?.focus({ preventScroll: true });
    }
  }, [focusGenres, section]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    void subscribeOAuthCompleted((event) => {
      if (!active) return;
      setPendingOAuth(null);
      setOauthCallbackInput("");
      setCloudBusy(false);
      setMalBusy(false);
      if (event.ok && event.overview) {
        onOverviewChanged(event.overview);
        onNotify(
          event.provider === "googleDrive"
            ? t.settings.cloudConnectedBadge
            : t.settings.savedToast,
        );
      } else if (event.error) {
        setActionError(event.error);
      }
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [onNotify, onOverviewChanged, t.settings.cloudConnectedBadge, t.settings.savedToast]);

  useEffect(() => {
    if (!pendingOAuth) return;
    const provider = pendingOAuth.provider;
    let checking = false;

    const refreshIfConnected = async () => {
      if (checking) return;
      checking = true;
      try {
        const next = await getIntegrationsOverview();
        const connected =
          provider === "googleDrive"
            ? next.cloud.connected
            : next.trackers.myAnimeList.connected;
        if (connected) {
          onOverviewChanged(next);
          setPendingOAuth(null);
          setOauthCallbackInput("");
          onNotify(
            provider === "googleDrive"
              ? t.settings.cloudConnectedBadge
              : t.settings.savedToast,
          );
        }
      } catch {
        // Ignore transient foreground refresh errors
      } finally {
        checking = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshIfConnected();
      }
    };
    const onFocus = () => {
      void refreshIfConnected();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [onNotify, onOverviewChanged, pendingOAuth, t.settings.cloudConnectedBadge, t.settings.savedToast]);

  const toggleDraftGenre = (id: string) => {
    setDraftGenres((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const genresDirty =
    draftGenres.length !== appState.favoriteGenres.length ||
    draftGenres.some((g, idx) => g !== appState.favoriteGenres[idx]);

  const handleConnectDrive = async () => {
    setCloudBusy(true);
    setActionError(null);
    try {
      const res = await connectGoogleDrive({
        clientId: googleClientId.trim() || undefined,
        clientSecret: googleClientSecret.trim() || undefined,
        useDeeplink: appState.isMobile,
      });
      onOverviewChanged(res.overview);
      if (res.completed) {
        onNotify(t.settings.cloudConnectedBadge);
      } else {
        setPendingOAuth(res);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      if (msg.toLowerCase().includes("client id")) {
        setShowCloudAdvanced(true);
      }
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLinkCloudFolder = async (folderPath: string, providerLabel?: string) => {
    if (!folderPath.trim()) return;
    setCloudBusy(true);
    setActionError(null);
    try {
      const next = await connectLocalCloudFolder(folderPath.trim(), providerLabel);
      onOverviewChanged(next);
      setManualFolderPath("");
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSyncCloudNow = async () => {
    setCloudBusy(true);
    setActionError(null);
    try {
      const res = await runCloudSyncNow(cloudMode);
      onOverviewChanged(res.overview, res.appState);
      onNotify(t.settings.cloudSyncDoneToast(res.report.totalMangas));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDisconnectCloud = async () => {
    setCloudBusy(true);
    setActionError(null);
    try {
      const next = await disconnectCloud();
      onOverviewChanged(next);
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveAnilist = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setAnilistBusy(true);
    setActionError(null);
    try {
      const next = await saveAnilistCredentials({
        clientId: anilistClientId.trim() || "18641",
        accessToken: anilistToken,
        verify: true,
      });
      onOverviewChanged(next);
      setAnilistToken("");
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnilistBusy(false);
    }
  };

  const handleDisconnectAnilist = async () => {
    setAnilistBusy(true);
    setActionError(null);
    try {
      const next = await disconnectAnilist();
      onOverviewChanged(next);
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnilistBusy(false);
    }
  };

  const handleConnectMal = async () => {
    setMalBusy(true);
    setActionError(null);
    try {
      const res = await connectMyAnimeList({
        clientId: malClientId.trim() || undefined,
        clientSecret: malClientSecret.trim() || undefined,
        useDeeplink: appState.isMobile,
      });
      onOverviewChanged(res.overview);
      if (res.completed) {
        onNotify(t.settings.savedToast);
      } else {
        setPendingOAuth(res);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      if (msg.toLowerCase().includes("client id")) {
        setShowMalAdvanced(true);
      }
    } finally {
      setMalBusy(false);
    }
  };

  const handleSyncMalNow = async () => {
    setMalBusy(true);
    setActionError(null);
    try {
      const res = await syncMyAnimeListNow();
      onOverviewChanged(res.overview, res.appState);
      onNotify(t.settings.malSyncDoneToast(res.report.importedFromMal, res.report.pushedToMal));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setMalBusy(false);
    }
  };

  const handleDisconnectMal = async () => {
    setMalBusy(true);
    setActionError(null);
    try {
      const next = await disconnectMyAnimeList();
      onOverviewChanged(next);
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setMalBusy(false);
    }
  };

  const handleCompletePendingOAuth = async () => {
    if (!pendingOAuth) return;
    const provider = pendingOAuth.provider === "myAnimeList" ? "myAnimeList" : "googleDrive";
    setActionError(null);
    setCloudBusy(true);
    setMalBusy(true);
    try {
      const next = await completeOAuthCallback(provider, oauthCallbackInput);
      onOverviewChanged(next);
      setPendingOAuth(null);
      setOauthCallbackInput("");
      onNotify(t.settings.savedToast);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudBusy(false);
      setMalBusy(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setActionError(null);
    try {
      const info = await checkMangoraUpdates();
      setUpdateInfo(info);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setActionError(null);
    try {
      if (!appState.isMobile && isTauriRuntime()) {
        const savedPath = await exportLibraryBackupFile();
        onNotify(`${t.settings.backupExportedToast}: ${savedPath}`);
      } else {
        const json = await exportLibraryBackupJson();
        await shareOrDownloadBackupJson(json, "library_sync.json");
        onNotify(t.settings.backupExportedToast);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackupFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBackupBusy(true);
    setActionError(null);
    try {
      const payload = await file.text();
      const res = await importLibraryBackupJson(payload);
      onBackupImported?.(res);
      onNotify(t.settings.backupImportedToast(res.totalMangas, res.totalReadChapters));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupBusy(false);
    }
  };

  const cloud = overview?.cloud;
  const anilist = overview?.trackers.anilist;
  const mal = overview?.trackers.myAnimeList;

  const openSection = (id: SettingsSection) => {
    if (section === id) return;
    setSection(id);
    settingsRoot.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={settingsRoot} className="space-y-5 sm:space-y-7">
      <h1 className="font-display text-3xl sm:text-4xl">{t.nav.settings}</h1>
      <div className="flex flex-col gap-5">
        <nav aria-label={t.nav.settings} className="sticky top-0 z-10 min-w-0 bg-[var(--paper)] pt-1 pb-2">
          <select
            aria-label={t.settings.sectionPicker}
            aria-controls={`settings-panel-${section}`}
            value={section}
            onChange={(event) => openSection(event.target.value as SettingsSection)}
            className="min-h-11 w-full border-2 border-[var(--ink)] bg-[var(--surface)] px-3 py-2 font-mono-editorial text-sm font-bold text-[var(--ink)] lg:hidden"
          >
            {settingsSections.map(({ id }) => (
              <option key={id} value={id}>{t.settings.sections[id]}</option>
            ))}
          </select>
          <div className="hidden grid-cols-3 gap-2 lg:grid xl:grid-cols-6">
            {settingsSections.map(({ id, icon: Icon }) => (
              <button
                key={id}
                id={`settings-nav-${id}`}
                type="button"
                aria-current={section === id ? "true" : undefined}
                aria-controls={`settings-panel-${id}`}
                onClick={() => openSection(id)}
                className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 border-2 border-[var(--ink)] bg-[var(--surface)] px-3 py-2 text-start text-xs font-bold text-[var(--ink)] transition-colors hover:bg-[var(--paper)] aria-current:bg-[var(--ink)] aria-current:text-[var(--paper)] aria-current:shadow-[3px_3px_0_var(--line)] aria-current:hover:bg-[var(--ink)]"
              >
                <Icon size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0">{t.settings.sections[id]}</span>
              </button>
            ))}
          </div>
        </nav>
        <div className="min-w-0 space-y-4">
          {actionError && (
            <div role="alert" className="editorial-callout px-4 py-3 text-xs font-bold text-[var(--red-text)]">
              {actionError}
            </div>
          )}

          {pendingOAuth && (
            <section className="editorial-callout space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl">{t.settings.oauthPendingTitle}</h3>
                <div className="flex flex-wrap gap-2">
                  {pendingOAuth.authorizeUrl && (
                    <button
                      type="button"
                      onClick={() => void onOpenExternal(pendingOAuth.authorizeUrl!)}
                      className="editorial-btn-secondary text-xs"
                    >
                      {t.settings.oauthReopenBrowserBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPendingOAuth(null);
                      setOauthCallbackInput("");
                    }}
                    className="editorial-btn-secondary text-xs"
                  >
                    {t.settings.oauthCancelBtn}
                  </button>
                </div>
              </div>
              <p className="text-sm text-[var(--muted)]">{t.settings.oauthPendingDesc}</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={oauthCallbackInput}
                  onChange={(e) => setOauthCallbackInput(e.target.value)}
                  placeholder={t.settings.oauthCallbackPlaceholder}
                  className="min-w-[240px] flex-1 border-2 border-[var(--ink)] bg-[var(--paper)] px-3 py-2 font-mono-editorial text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  disabled={!oauthCallbackInput.trim() || cloudBusy || malBusy}
                  onClick={() => void handleCompletePendingOAuth()}
                  className="editorial-btn-primary text-xs"
                >
                  {t.settings.oauthCompleteBtn}
                </button>
              </div>
            </section>
          )}

          <div
            id="settings-panel-appearance"
            role="region"
            aria-labelledby="settings-nav-appearance"
            hidden={section !== "appearance"}
            className="space-y-4"
          >
            <section className="editorial-card p-6">
              <h2 className="font-display mb-4 text-2xl">{t.settings.appearanceTitle}</h2>

              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <div className="mb-2 text-sm font-bold">{t.settings.languageLabel}</div>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { id: "es", label: "Español (ES)" },
                        { id: "en", label: "English (EN)" },
                      ] as const
                    ).map((option) => {
                      const active = appState.uiLanguage === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={isSaving}
                          onClick={() => void onChangeLanguage(option.id)}
                          className={`cursor-pointer border-2 border-[var(--ink)] px-4 py-3 text-left text-sm font-bold ${
                            active
                              ? "bg-[var(--ink)] text-[var(--paper)] shadow-[3px_3px_0_var(--red)]"
                              : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-sm font-bold">{t.settings.themeLabel}</div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void onChangeTheme("paper")}
                      className={`cursor-pointer border-2 border-[var(--ink)] p-3 text-left ${
                        appState.themeMode === "paper"
                          ? "bg-[var(--ink)] text-[var(--paper)] shadow-[3px_3px_0_var(--red)]"
                          : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-sm font-bold">
                        <Sun className="h-4 w-4" aria-hidden="true" />
                        <span>{t.settings.paperName}</span>
                      </div>
                      <div
                        className={`text-xs ${
                          appState.themeMode === "paper" ? "text-[var(--paper)]" : "text-[var(--muted)]"
                        }`}
                      >
                        {t.settings.paperDesc}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void onChangeTheme("ink")}
                      className={`cursor-pointer border-2 border-[var(--ink)] p-3 text-left ${
                        appState.themeMode === "ink"
                          ? "bg-[var(--ink)] text-[var(--paper)] shadow-[3px_3px_0_var(--red)]"
                          : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-sm font-bold">
                        <Moon className="h-4 w-4" aria-hidden="true" />
                        <span>{t.settings.inkName}</span>
                      </div>
                      <div
                        className={`text-xs ${
                          appState.themeMode === "ink" ? "text-[var(--paper)]" : "text-[var(--muted)]"
                        }`}
                      >
                        {t.settings.inkDesc}
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <AppearanceCustomizerPanel language={appState.uiLanguage} />

            {onUpdateAnimePrefs && (
              <section className="editorial-card space-y-5 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="eyebrow mb-1">
                      {appState.uiLanguage === "en" ? "Anime Mode" : "Modo Anime"}
                    </p>
                    <h2 className="font-display text-2xl">
                      {appState.uiLanguage === "en"
                        ? "Anime Atmosphere & Playback"
                        : "Ambiente y Reproducción Anime"}
                    </h2>
                    <p className="text-sm text-[var(--muted)]">
                      {appState.uiLanguage === "en"
                        ? "Pick which visual theme activates automatically when switching Mangora to Anime."
                        : "Elige qué estética visual se activa automáticamente al pulsar el switch a Anime."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-mono-editorial text-xs">
                    <Tv className="h-4 w-4 text-[var(--red-text)]" />
                    <span>{appState.mediaMode === "anime" ? "ANIME ACTIVO" : "MANGA ACTIVO"}</span>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {(["edgerunners", "sakura"] as const).map((themeId) => {
                    const spec = ANIME_THEME_SPECS[themeId];
                    const active = appState.animeTheme === themeId;
                    const Icon = themeId === "edgerunners" ? Zap : Sparkles;
                    return (
                      <button
                        key={themeId}
                        type="button"
                        disabled={isSaving}
                        onClick={() => void onUpdateAnimePrefs({ animeTheme: themeId })}
                        className={`cursor-pointer border-2 border-[var(--ink)] p-4 text-left transition-colors ${
                          active
                            ? "bg-[var(--ink)] text-[var(--paper)] shadow-[4px_4px_0_var(--red)]"
                            : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                        }`}
                      >
                        <div className="mb-3 flex h-7 overflow-hidden border border-[var(--ink)]">
                          <span className="flex-[2]" style={{ background: spec.paper }} />
                          <span className="flex-1" style={{ background: spec.surface }} />
                          <span className="flex-1" style={{ background: spec.red }} />
                          <span className="flex-1" style={{ background: spec.shadow_color }} />
                        </div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-sm font-bold">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {appState.uiLanguage === "en" ? spec.name_en : spec.name_es}
                            </span>
                          </span>
                          <span className="font-mono-editorial text-[10px] uppercase">
                            {active
                              ? appState.uiLanguage === "en"
                                ? "ACTIVE"
                                : "ACTIVO"
                              : spec.is_dark
                                ? "DARK"
                                : "LIGHT"}
                          </span>
                        </div>
                        <p
                          className={`text-xs ${
                            active ? "text-[var(--paper)] opacity-90" : "text-[var(--muted)]"
                          }`}
                        >
                          {appState.uiLanguage === "en"
                            ? spec.description_en
                            : spec.description_es}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid gap-4 border-t border-[var(--line)] pt-4 md:grid-cols-2">
                  <div>
                    <div className="mb-2 font-mono-editorial text-xs font-bold uppercase text-[var(--muted)]">
                      {appState.uiLanguage === "en"
                        ? "Default Anime Source"
                        : "Proveedor Anime por defecto"}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(desktop
                        ? ([
                            { id: "animeav1", label: "AnimeAV1" },
                            { id: "jkanime", label: "JKAnime" },
                          ] as const)
                        : ([
                            { id: "animeav1", label: "AnimeAV1" },
                            { id: "tioanime", label: "TioAnime" },
                          ] as const)
                      ).map((prov) => (
                        <button
                          key={prov.id}
                          type="button"
                          disabled={isSaving}
                          onClick={() => void onUpdateAnimePrefs({ animeProvider: prov.id })}
                          className={`cursor-pointer border-2 border-[var(--ink)] px-3 py-2 font-mono-editorial text-xs font-bold ${
                            appState.animeProvider === prov.id
                              ? "bg-[var(--red)] text-white"
                              : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
                          }`}
                        >
                          {prov.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 font-mono-editorial text-xs font-bold uppercase text-[var(--muted)]">
                      {appState.uiLanguage === "en"
                        ? "Preferred Audio / Subtitles"
                        : "Variante preferida"}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "sub", label: "SUB" },
                          { id: "dub", label: "DUB" },
                        ] as const
                      ).map((variant) => (
                        <button
                          key={variant.id}
                          type="button"
                          disabled={isSaving}
                          onClick={() => void onUpdateAnimePrefs({ animeVariant: variant.id })}
                          className={`cursor-pointer border-2 border-[var(--ink)] px-3 py-2 font-mono-editorial text-xs font-bold ${
                            appState.animeVariant === variant.id
                              ? "bg-[var(--ink)] text-[var(--paper)]"
                              : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
                          }`}
                        >
                          {variant.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          <div
            id="settings-panel-catalog"
            role="region"
            aria-labelledby="settings-nav-catalog"
            hidden={section !== "catalog"}
            className="space-y-4"
          >
            <section className="editorial-card-muted p-6">
              <h2 className="font-display mb-1 text-2xl">{t.settings.providerTitle}</h2>
              <p className="mb-4 text-sm text-[var(--muted)]">{t.settings.providerDesc}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {appState.availableProviders.map((prov) => {
                  const active = appState.activeProvider === prov.id;
                  return (
                    <button
                      key={prov.id}
                      type="button"
                      disabled={isSaving}
                      onClick={() => void onChangeProvider(prov.id)}
                      className={`flex cursor-pointer items-center justify-between border-2 border-[var(--ink)] px-3 py-2.5 text-left text-xs font-bold ${
                        active
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
                      }`}
                    >
                      <span>{prov.badge}</span>
                      {active && <Check className="h-3.5 w-3.5 text-[var(--paper)]" />}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="editorial-card-muted p-6">
              <h2 ref={genresHeading} tabIndex={-1} className="font-display mb-1 scroll-mt-20 text-2xl lg:scroll-mt-32 xl:scroll-mt-20">
                {t.settings.genresTitle}
              </h2>
              <p className="mb-4 text-sm text-[var(--muted)]">{t.settings.genresDesc}</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {GENRE_OPTIONS.map((genre) => {
                  const selected = draftGenres.includes(genre.id);
                  return (
                    <button
                      key={genre.id}
                      type="button"
                      data-selected={selected}
                      onClick={() => toggleDraftGenre(genre.id)}
                      className="editorial-chip px-3 py-1.5 text-xs"
                    >
                      {selected && <Check className="h-3 w-3 text-[var(--red-text)]" />}
                      <span>{appState.uiLanguage === "en" ? genre.labelEn : genre.labelEs}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={isSaving || !genresDirty}
                onClick={() => void onSaveGenres(draftGenres)}
                className="editorial-btn-primary text-xs"
              >
                <span>{t.settings.saveGenresBtn}</span>
              </button>
            </section>
          </div>

          <div
            id="settings-panel-cloud"
            role="region"
            aria-labelledby="settings-nav-cloud"
            hidden={section !== "cloud"}
            className="space-y-4"
          >
            <section className="editorial-card min-w-0 space-y-4 overflow-hidden p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h2 className="font-display flex items-center gap-2 text-2xl">
                    <Cloud className="h-5 w-5 shrink-0 text-[var(--red-text)]" aria-hidden="true" />
                    <span className="min-w-0">{t.settings.cloudTitle}</span>
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{t.settings.cloudDesc}</p>
                </div>
                <span
                  className={`shrink-0 border border-[var(--ink)] px-2 py-1 font-mono-editorial text-[11px] font-bold uppercase ${
                    cloud?.connected
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-[var(--surface)] text-[var(--muted)]"
                  }`}
                >
                  {cloud?.connected ? t.settings.cloudConnectedBadge : t.settings.cloudDisconnectedBadge}
                </span>
              </div>

              <div className="editorial-box-thin p-3 font-mono-editorial text-xs">
                <div className="font-bold">{cloud?.summary ?? t.settings.cloudDisconnectedBadge}</div>
                {cloud?.lastSyncAt && (
                  <div className="mt-1 text-[var(--muted)]">
                    {t.settings.cloudLastSyncLabel} {cloud.lastSyncAt}
                  </div>
                )}
              </div>

              {cloud?.connected ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Cloud sync mode"
                      value={cloudMode}
                      onChange={(e) => setCloudMode(e.target.value as "libraryOnly" | "fullSync")}
                      className="min-h-[42px] border-2 border-[var(--ink)] bg-[var(--paper)] px-3 text-xs font-bold text-[var(--ink)]"
                    >
                      <option value="libraryOnly">{t.settings.cloudModeLibrary}</option>
                      <option value="fullSync">
                        {!desktop
                          ? appState.uiLanguage === "en"
                            ? "Library + Drive chapters catalog"
                            : "Biblioteca + Catálogo de capítulos en Drive"
                          : t.settings.cloudModeFull}
                      </option>
                    </select>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={() => void handleSyncCloudNow()}
                      className="editorial-btn-primary text-xs"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${cloudBusy ? "animate-spin" : ""}`} aria-hidden="true" />
                      <span>{cloudBusy ? t.settings.cloudSyncingBtn : t.settings.cloudSyncNowBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={() => void handleDisconnectCloud()}
                      className="editorial-btn-secondary text-xs"
                    >
                      <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.settings.cloudDisconnectBtn}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={() => void handleConnectDrive()}
                      className="editorial-btn-primary text-xs"
                    >
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{cloudBusy ? t.settings.cloudConnectingBtn : t.settings.cloudConnectDriveBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCloudAdvanced((prev) => !prev)}
                      className="cursor-pointer font-mono-editorial text-xs font-bold underline"
                    >
                      {t.settings.cloudAdvancedToggle}
                    </button>
                  </div>

                  {(showCloudAdvanced || (!desktop && !cloud?.hasEmbeddedOauth && !cloud?.savedClientId)) && (
                    <div className="editorial-box-thin space-y-2 p-3">
                      {!desktop ? (
                        <p className="text-xs text-[var(--muted)]">
                          {appState.uiLanguage === "en"
                            ? `Web OAuth: create a "Web application" Client ID in Google Cloud Console, add ${typeof window !== "undefined" ? window.location.origin : "https://tomahawk1103.github.io"} under Authorized JavaScript origins, and paste the Client ID below.`
                            : `OAuth Web: en Google Cloud Console crea un ID de cliente tipo «Aplicación web», añade ${typeof window !== "undefined" ? window.location.origin : "https://tomahawk1103.github.io"} en «Orígenes de JavaScript autorizados» y pega aquí el Client ID.`}
                        </p>
                      ) : (
                        !cloud?.hasEmbeddedOauth &&
                        !cloud?.savedClientId && (
                          <p className="text-xs text-[var(--muted)]">{t.settings.cloudMissingClientIdHint}</p>
                        )
                      )}
                      <input
                        type="text"
                        value={googleClientId}
                        onChange={(e) => setGoogleClientId(e.target.value)}
                        placeholder={
                          cloud?.savedClientId ??
                          (!desktop
                            ? "Client ID Web (...apps.googleusercontent.com)"
                            : t.settings.cloudClientIdPlaceholder)
                        }
                        className="min-w-0 w-full border border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-editorial text-xs text-[var(--ink)]"
                      />
                      {desktop && (
                        <input
                          type="password"
                          value={googleClientSecret}
                          onChange={(e) => setGoogleClientSecret(e.target.value)}
                          placeholder={t.settings.cloudClientSecretPlaceholder}
                          className="min-w-0 w-full border border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-editorial text-xs text-[var(--ink)]"
                        />
                      )}
                    </div>
                  )}

                  {desktop && cloud && cloud.detectedFolders.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[var(--muted)]">
                        {t.settings.cloudDetectedFoldersLabel}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {cloud.detectedFolders.map((folder) => (
                          <button
                            key={folder.path}
                            type="button"
                            disabled={cloudBusy}
                            onClick={() => void handleLinkCloudFolder(folder.path, folder.providerLabel)}
                            className="editorial-chip px-3 py-1.5 text-xs"
                          >
                            <FolderOpen className="h-3.5 w-3.5 text-[var(--red-text)]" aria-hidden="true" />
                            <span>{folder.providerLabel}</span>
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        {appState.uiLanguage === "en"
                          ? "Tip: If you sync Google Drive with Android or Web, use «Connect Google Drive (1-click)» above on every device instead of linking the local Drive Desktop folder to avoid duplicate MangaTUI (1) folders."
                          : "Consejo: si sincronizas Google Drive con Android o Web, usa «Conectar Google Drive (1 clic)» arriba en todos tus dispositivos en lugar de vincular la carpeta local de Drive Desktop para evitar carpetas duplicadas MangaTUI (1)."}
                      </p>
                    </div>
                  )}

                  {desktop && !appState.isMobile && (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={manualFolderPath}
                        onChange={(e) => setManualFolderPath(e.target.value)}
                        placeholder={t.settings.cloudManualFolderPlaceholder}
                        className="min-w-[180px] flex-1 border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-editorial text-xs text-[var(--ink)]"
                      />
                      <button
                        type="button"
                        disabled={cloudBusy || !manualFolderPath.trim()}
                        onClick={() => void handleLinkCloudFolder(manualFolderPath)}
                        className="editorial-btn-secondary text-xs"
                      >
                        {t.settings.cloudLinkFolderBtn}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <div
            id="settings-panel-trackers"
            role="region"
            aria-labelledby="settings-nav-trackers"
            hidden={section !== "trackers"}
            className="space-y-4"
          >
            <section className="editorial-card min-w-0 space-y-5 overflow-hidden p-6">
              <div>
                <h2 className="font-display text-2xl">{t.settings.trackersTitle}</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{t.settings.trackersDesc}</p>
              </div>

              {/* AniList block */}
              <div className="editorial-box-thin min-w-0 space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-lg">{t.settings.anilistLabel}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const effectiveId = encodeURIComponent(anilistClientId.trim() || "18641");
                      void onOpenExternal(
                        `https://anilist.co/api/v2/oauth/authorize?client_id=${effectiveId}&response_type=token`,
                      );
                    }}
                    className="cursor-pointer font-mono-editorial text-xs font-bold text-[var(--red-text)] underline"
                  >
                    {t.settings.anilistGetTokenLink}
                  </button>
                </div>

                {anilist?.connected ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-editorial text-xs font-bold">
                      {t.settings.anilistConnectedLabel(anilist.clientIdHint)}
                    </span>
                    <button
                      type="button"
                      disabled={anilistBusy}
                      onClick={() => void handleDisconnectAnilist()}
                      className="editorial-btn-secondary text-xs"
                    >
                      <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.settings.anilistDisconnectBtn}</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSaveAnilist(e)} className="space-y-2.5">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={anilistClientId}
                        onChange={(e) => setAnilistClientId(e.target.value)}
                        placeholder={t.settings.anilistClientIdLabel}
                        className="min-w-0 w-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-2 font-mono-editorial text-xs text-[var(--ink)]"
                      />
                      <input
                        type="password"
                        value={anilistToken}
                        onChange={(e) => setAnilistToken(e.target.value)}
                        placeholder={t.settings.anilistTokenLabel}
                        className="min-w-0 w-full border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-2 font-mono-editorial text-xs text-[var(--ink)]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={anilistBusy || !anilistToken.trim()}
                      className="editorial-btn-primary text-xs"
                    >
                      {anilistBusy ? t.settings.anilistSavingBtn : t.settings.anilistSaveBtn}
                    </button>
                  </form>
                )}
              </div>

              {/* MyAnimeList block */}
              <div className="editorial-box-thin space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-lg">{t.settings.malLabel}</span>
                  <span className="font-mono-editorial text-xs text-[var(--muted)]">
                    {mal?.summary ?? t.settings.cloudDisconnectedBadge}
                  </span>
                </div>

                {mal?.connected ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={malBusy}
                      onClick={() => void handleSyncMalNow()}
                      className="editorial-btn-primary text-xs"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${malBusy ? "animate-spin" : ""}`} aria-hidden="true" />
                      <span>{malBusy ? t.settings.malSyncingBtn : t.settings.malSyncBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={malBusy}
                      onClick={() => void handleDisconnectMal()}
                      className="editorial-btn-secondary text-xs"
                    >
                      <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.settings.malDisconnectBtn}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={malBusy}
                        onClick={() => void handleConnectMal()}
                        className="editorial-btn-primary text-xs"
                      >
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.settings.malConnectBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMalAdvanced((prev) => !prev)}
                        className="cursor-pointer font-mono-editorial text-xs font-bold underline"
                      >
                        {t.settings.malAdvancedToggle}
                      </button>
                    </div>

                    {showMalAdvanced && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={malClientId}
                          onChange={(e) => setMalClientId(e.target.value)}
                          placeholder={mal?.savedClientId ?? "MAL Client ID..."}
                          className="min-w-0 w-full border border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-editorial text-xs text-[var(--ink)]"
                        />
                        <input
                          type="password"
                          value={malClientSecret}
                          onChange={(e) => setMalClientSecret(e.target.value)}
                          placeholder="MAL Client Secret (opcional)"
                          className="min-w-0 w-full border border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1.5 font-mono-editorial text-xs text-[var(--ink)]"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>

          <div
            id="settings-panel-storage"
            role="region"
            aria-labelledby="settings-nav-storage"
            hidden={section !== "storage"}
            className="space-y-4"
          >
            <section className="editorial-box-thin p-6">
              <h2 className="font-display mb-4 text-2xl">{t.settings.storageTitle}</h2>
              <dl className="space-y-2.5 text-xs">
                <div>
                  <dt className="font-mono-editorial text-[var(--muted)]">
                    {t.settings.storageModeLabel}
                  </dt>
                  <dd className="font-mono-editorial font-bold">{appState.storageModeLabel}</dd>
                </div>
                <div>
                  <dt className="font-mono-editorial text-[var(--muted)]">{t.settings.dataDirLabel}</dt>
                  <dd className="font-mono-editorial break-all">{appState.dataDir}</dd>
                </div>
                <div>
                  <dt className="font-mono-editorial text-[var(--muted)]">
                    {t.settings.configDirLabel}
                  </dt>
                  <dd className="font-mono-editorial break-all">{appState.configDir}</dd>
                </div>
                <div>
                  <dt className="font-mono-editorial text-[var(--muted)]">
                    {t.settings.downloadsDirLabel}
                  </dt>
                  <dd className="font-mono-editorial break-all">{appState.downloadsDir}</dd>
                </div>
              </dl>

              {appState.canOpenDataFolder ? (
                <>
                  <button
                    type="button"
                    disabled={!desktop}
                    onClick={() => void onOpenDataFolder()}
                    className="editorial-btn-secondary mt-5 text-xs"
                  >
                    <FolderOpen className="h-4 w-4" aria-hidden="true" />
                    <span>{t.settings.openFolderBtn}</span>
                  </button>
                  {!desktop && <p className="mt-2 text-xs text-[var(--muted)]">{t.folderDesktopOnly}</p>}
                </>
              ) : (
                <p className="editorial-callout mt-5 p-3 text-xs text-[var(--muted)]">
                  {t.settings.mobileStorageNote}
                </p>
              )}

              <div className="mt-5 border-t border-[var(--line)] pt-4">
                <h3 className="font-mono-editorial text-xs font-bold uppercase text-[var(--ink)]">
                  {t.settings.portableBackupTitle}
                </h3>
                <p className="mt-1 text-xs text-[var(--muted)]">{t.settings.portableBackupDesc}</p>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportBackupFile(e)}
                  className="hidden"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={() => void handleExportBackup()}
                    className="editorial-btn-secondary text-xs"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.settings.exportBackupBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={() => backupFileInputRef.current?.click()}
                    className="editorial-btn-secondary text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.settings.importBackupBtn}</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          <div
            id="settings-panel-app"
            role="region"
            aria-labelledby="settings-nav-app"
            hidden={section !== "app"}
            className="space-y-4"
          >
            <section className="editorial-card-muted space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-2xl">{t.settings.updatesTitle}</h2>
                  <p className="font-mono-editorial text-xs text-[var(--muted)]">
                    {t.settings.updatesCurrentLabel}: v{appState.appVersion}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdates}
                  onClick={() => void handleCheckUpdates()}
                  className="editorial-btn-secondary text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdates ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>{checkingUpdates ? t.settings.updatesCheckingBtn : t.settings.updatesCheckBtn}</span>
                </button>
              </div>

              {updateInfo && (() => {
                const showAndroidApk = Boolean(updateInfo.androidApkUrl && appState.platform === "android");
                const hasDirectMobileDownload = showAndroidApk;
                return (
                  <div className="editorial-callout space-y-2 p-4 text-xs">
                    <div className="font-bold">
                      {updateInfo.updateAvailable
                        ? t.settings.updatesAvailableLabel(updateInfo.latestVersion)
                        : t.settings.updatesUpToDate}
                    </div>
                    {updateInfo.releaseNotes && (
                      <p className="whitespace-pre-wrap text-[var(--muted)]">{updateInfo.releaseNotes}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {showAndroidApk && updateInfo.androidApkUrl && (
                        <button
                          type="button"
                          onClick={() => void onOpenExternal(updateInfo.androidApkUrl!)}
                          className="editorial-btn-primary text-xs"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.settings.updatesDownloadApkBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onOpenExternal(updateInfo.releaseUrl)}
                        className={
                          hasDirectMobileDownload
                            ? "editorial-btn-secondary text-xs"
                            : "editorial-btn-primary text-xs"
                        }
                      >
                        <span>{t.settings.updatesOpenReleaseBtn}</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>

            <section className="editorial-card-muted flex flex-col justify-between gap-4 p-6">
              <div>
                <h2 className="font-display flex items-center gap-2 text-2xl">
                  <MessageSquarePlus className="h-5 w-5 text-[var(--red-text)]" aria-hidden="true" />
                  <span>{t.settings.mailboxCardTitle}</span>
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{t.settings.mailboxCardDesc}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={onOpenFeedback} className="editorial-btn-primary text-xs">
                  <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                  <span>{t.settings.mailboxOpenBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onOpenExternal(
                      overview?.supportConfig.websiteUrl ??
                        defaultBrowserIntegrationsOverview().supportConfig.websiteUrl,
                    )
                  }
                  className="editorial-btn-secondary text-xs"
                >
                  <Globe className="h-4 w-4" aria-hidden="true" />
                  <span>{t.support.websiteBtn}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {overview?.mangaTuiDetected && !appState.isMobile && (
                  <button
                    type="button"
                    onClick={() => void onOpenMangaTui()}
                    className="editorial-btn-secondary text-xs"
                  >
                    <Terminal className="h-4 w-4" aria-hidden="true" />
                    <span>{t.settings.desktopTuiOpenBtn}</span>
                  </button>
                )}
              </div>
              {overview?.mangaTuiDetected && !appState.isMobile && (
                <p className="text-xs text-[var(--muted)]">{t.settings.desktopTuiDesc}</p>
              )}
            </section>

            <section className="editorial-callout flex flex-col justify-between p-6">
              <div>
                <h2 className="font-display mb-2 text-2xl">{t.settings.tourTitle}</h2>
                <p className="mb-5 text-sm text-[var(--muted)]">{t.settings.tourDesc}</p>
              </div>
              <button
                type="button"
                onClick={onRelaunchTour}
                className="editorial-btn-primary text-xs"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{t.settings.relaunchTourBtn}</span>
              </button>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

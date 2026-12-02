import { BookOpen, Moon, Sparkles, Sun, Tv, Zap } from "lucide-react";
import type {
  AnimeTheme,
  MediaMode,
  NavSection,
  ProviderOption,
  ThemeMode,
  UiLanguage,
} from "../types/mangora";
import { getTranslations } from "../lib/i18n";
import { MangaLofiControl } from "./MangaLofiControl";

interface TopBarProps {
  activeSection: NavSection;
  uiLanguage: UiLanguage;
  themeMode: ThemeMode;
  activeProvider: string;
  availableProviders: ProviderOption[];
  mediaMode?: MediaMode;
  animeTheme?: AnimeTheme;
  animeProvider?: string;
  onChangeMediaMode?: (mode: MediaMode) => void;
  onChangeAnimeTheme?: (theme: AnimeTheme) => void;
  onToggleTheme: () => void;
  onChangeLanguage: (lang: UiLanguage) => void;
  onGoHome?: () => void;
}

const SECTION_PATH: Record<NavSection, string> = {
  home: "biblioteca",
  explore: "explorar",
  downloads: "descargas",
  settings: "ajustes",
  support: "comunidad",
};

const ANIME_SECTION_PATH: Record<NavSection, string> = {
  home: "anime / cartelera",
  explore: "anime / explorar",
  downloads: "anime / descargas",
  settings: "anime / ajustes",
  support: "anime / comunidad",
};

export function TopBar({
  activeSection,
  uiLanguage,
  themeMode,
  activeProvider,
  availableProviders,
  mediaMode = "manga",
  animeTheme = "edgerunners",
  animeProvider = "animeav1",
  onChangeMediaMode,
  onChangeAnimeTheme,
  onToggleTheme,
  onChangeLanguage,
  onGoHome,
}: TopBarProps) {
  const t = getTranslations(uiLanguage);
  const currentProvider = availableProviders.find((p) => p.id === activeProvider);
  const isAnime = mediaMode === "anime";
  const animeProviderLabel =
    animeProvider === "jkanime"
      ? "JKAnime"
      : animeProvider === "tioanime"
        ? "TioAnime"
        : "AnimeAV1";

  return (
    <header className="ink-bar safe-top-bar flex shrink-0 items-center justify-between gap-2 border-b-2 border-[var(--ink)] px-3 pb-2.5 text-xs sm:gap-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onGoHome}
          aria-label={`Mangora — ${t.nav.home}`}
          className="flex min-w-0 cursor-pointer touch-manipulation items-center gap-2 text-left transition-opacity hover:opacity-85"
        >
          <span
            className="grid h-6 w-6 shrink-0 place-items-center border border-[#f8f7f1] bg-[var(--red)] font-mono-editorial text-[11px] font-bold tracking-tighter text-white md:hidden"
            aria-hidden="true"
          >
            {isAnime ? "A!" : "M!"}
          </span>
          <span className="ink-dots hidden shrink-0 md:flex" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="truncate font-bold tracking-tight">
            &gt;_ mangora / {isAnime ? ANIME_SECTION_PATH[activeSection] : SECTION_PATH[activeSection]}
          </span>
        </button>
        <span className="hidden border border-[#55554f] px-2 py-0.5 text-[11px] text-[var(--bar-accent)] sm:inline-block">
          {t.topBar.providerPrefix}: {isAnime ? animeProviderLabel : (currentProvider?.badge ?? activeProvider)}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {onChangeMediaMode && (
          <div
            role="group"
            aria-label="Manga / Anime"
            className="inline-flex border border-[#55554f]"
          >
            <button
              type="button"
              onClick={() => onChangeMediaMode("manga")}
              className={`flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase transition-colors ${
                !isAnime ? "bg-[#f8f7f1] text-[#191918]" : "bg-transparent text-[#e4e3db] hover:bg-[#2d2d2a]"
              }`}
            >
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Manga</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMediaMode("anime")}
              className={`flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase transition-colors ${
                isAnime ? "bg-[var(--red)] text-white" : "bg-transparent text-[#e4e3db] hover:bg-[#2d2d2a]"
              }`}
            >
              <Tv className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Anime</span>
            </button>
          </div>
        )}

        {!isAnime && <MangaLofiControl uiLanguage={uiLanguage} variant="topbar" />}

        <div
          role="group"
          aria-label={t.topBar.languageLabel}
          className="inline-flex border border-[#55554f]"
        >
          {(["es", "en"] as const).map((lang) => {
            const active = uiLanguage === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => onChangeLanguage(lang)}
                className={`min-h-[36px] cursor-pointer touch-manipulation px-2.5 py-1 text-[11px] font-bold uppercase transition-colors ${
                  active ? "bg-[var(--red)] text-white" : "bg-transparent text-[#e4e3db] hover:bg-[#2d2d2a]"
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>

        {isAnime && onChangeAnimeTheme ? (
          <button
            type="button"
            onClick={() =>
              onChangeAnimeTheme(animeTheme === "edgerunners" ? "sakura" : "edgerunners")
            }
            title="Edgerunners / Sakura"
            className="inline-flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-1.5 border border-[#55554f] px-2.5 py-1 text-[11px] font-bold text-[#f8f7f1] transition-colors hover:border-[var(--red)] hover:bg-[var(--red)]"
          >
            {animeTheme === "edgerunners" ? (
              <Zap className="h-3.5 w-3.5 text-[#fcee0a]" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#f9a8d4]" aria-hidden="true" />
            )}
            <span className="hidden md:inline">
              {animeTheme === "edgerunners" ? "Edgerunners" : "Sakura"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleTheme}
            title={t.themeToggleLabel}
            className="inline-flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-1.5 border border-[#55554f] px-2.5 py-1 text-[11px] font-bold text-[#f8f7f1] transition-colors hover:border-[var(--red)] hover:bg-[var(--red)]"
          >
            {themeMode === "paper" ? (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden md:inline">
              {themeMode === "paper" ? t.themePaper : t.themeInk}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}

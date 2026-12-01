import type {
  MangoraAppearanceConfig,
  PaletteSpec,
  ReaderBackgroundSpec,
  UiLanguage,
} from "./types";
import type { AnimeTheme, MediaMode } from "../../types/mangora";

export interface AnimeThemeSpec {
  id: AnimeTheme;
  name_es: string;
  name_en: string;
  description_es: string;
  description_en: string;
  is_dark: boolean;
  paper: string;
  surface: string;
  surface_elevated: string;
  ink: string;
  red: string;
  red_hover: string;
  red_text: string;
  muted: string;
  line: string;
  focus: string;
  bar_bg: string;
  bar_fg: string;
  bar_accent: string;
  shadow_color: string;
  accent_secondary: string;
  accent_tertiary: string;
}

export const ANIME_THEME_SPECS: Record<AnimeTheme, AnimeThemeSpec> = {
  edgerunners: {
    id: "edgerunners",
    name_es: "Edgerunners · Cyber Neon",
    name_en: "Edgerunners · Cyber Neon",
    description_es: "Night City tras la lluvia: noche violeta, magenta neón, amarillo ácido, HUD cian y la luna de Lucy.",
    description_en: "Night City after the rain: violet night, neon magenta, acid yellow, cyan HUD and Lucy's moon.",
    is_dark: true,
    paper: "#0b0912",
    surface: "#141020",
    surface_elevated: "#1c1630",
    ink: "#f1ecff",
    red: "#ff2e88",
    red_hover: "#ff4f9b",
    red_text: "#fcee0a",
    muted: "#a59cc4",
    line: "#2e2547",
    focus: "#2de2e6",
    bar_bg: "#06050b",
    bar_fg: "#fcee0a",
    bar_accent: "#2de2e6",
    shadow_color: "#2de2e6",
    accent_secondary: "#fcee0a",
    accent_tertiary: "#2de2e6",
  },
  sakura: {
    id: "sakura",
    name_es: "Sakura · Cerezos en Flor",
    name_en: "Sakura · Cherry Blossom",
    description_es: "Hanami al atardecer: papel de pétalo, rosa cerezo, tinta sumi-ciruela, glicinia y torii bermellón.",
    description_en: "Hanami at dusk: petal paper, cherry rose, sumi-plum ink, wisteria and a vermilion torii.",
    is_dark: false,
    paper: "#fdf6f4",
    surface: "#f8e9e8",
    surface_elevated: "#ffffff",
    ink: "#2b1d24",
    red: "#b83b62",
    red_hover: "#9a2f51",
    red_text: "#a8325a",
    muted: "#6e5560",
    line: "#ead3d6",
    focus: "#7a5c99",
    bar_bg: "#2b1d24",
    bar_fg: "#fdf6f4",
    bar_accent: "#f4b6c8",
    shadow_color: "#f0a7bd",
    accent_secondary: "#f0a7bd",
    accent_tertiary: "#7a5c99",
  },
};

export const DEFAULT_APPEARANCE_CONFIG: MangoraAppearanceConfig = {
  palette: "classic_paper",
  library_density: "comfortable",
  explore_density: "comfortable",
  library_view_mode: "grid",
  library_sort: "last_read",
  explore_sort: "relevance",
  reader_background: "theme_default",
  show_screentone_accents: true,
};

export const BUILTIN_PALETTES: PaletteSpec[] = [
  {
    id: "classic_paper",
    name_es: "Papel Clásico",
    name_en: "Classic Paper",
    description_es: "Papel washi cálido, tinta sumi y rojo bermellón de sello hanko.",
    description_en: "Warm washi paper, sumi ink and hanko-seal vermilion.",
    is_dark: false,
    paper: "#f6f3ea",
    surface: "#ebe6d8",
    ink: "#1b1916",
    red: "#c7372c",
    red_hover: "#9f2a21",
    muted: "#5e5a51",
    line: "#cfc8b7",
    focus: "#1f5f99",
    reader_bar_bg: "#1b1916",
    reader_bar_fg: "#f6f3ea",
  },
  {
    id: "night_ink",
    name_es: "Tinta Nocturna",
    name_en: "Night Ink",
    description_es: "Tinta sumi profunda con texto marfil sin deslumbrar y acentos coral.",
    description_en: "Deep sumi ink with glare-free ivory text and coral accents.",
    is_dark: true,
    paper: "#121215",
    surface: "#1c1c21",
    ink: "#ece7dc",
    red: "#ff6f5e",
    red_hover: "#e5503f",
    muted: "#a8a49a",
    line: "#34343b",
    focus: "#7cc4ff",
    reader_bar_bg: "#0a0a0c",
    reader_bar_fg: "#ece7dc",
  },
  {
    id: "editorial_sepia",
    name_es: "Sepia Editorial",
    name_en: "Editorial Sepia",
    description_es: "Tomo antiguo: papel envejecido, tinta tostada y rojo bengala.",
    description_en: "Vintage tankōbon: aged paper, toasted ink and bengara red.",
    is_dark: false,
    paper: "#f3e8d0",
    surface: "#e8dabb",
    ink: "#2e2219",
    red: "#a33a26",
    red_hover: "#7d2b1b",
    muted: "#6a5845",
    line: "#d1bf9c",
    focus: "#2c6788",
    reader_bar_bg: "#2e2219",
    reader_bar_fg: "#f3e8d0",
  },
  {
    id: "shonen_red",
    name_es: "Shonen Rojo",
    name_en: "Shonen Red",
    description_es: "Revista semanal: papel blanco brillante y rojo shōnen de portada.",
    description_en: "Weekly magazine: bright white stock and cover-splash shōnen red.",
    is_dark: false,
    paper: "#fffdf8",
    surface: "#fbebe5",
    ink: "#141111",
    red: "#e0101e",
    red_hover: "#b30a16",
    muted: "#5c4f4f",
    line: "#eccac3",
    focus: "#0b5fbf",
    reader_bar_bg: "#141111",
    reader_bar_fg: "#fffdf8",
  },
  {
    id: "sumi_slate",
    name_es: "Sumi Grafito",
    name_en: "Sumi Slate",
    description_es: "Grafito índigo teñido aizome con acentos caqui.",
    description_en: "Aizome indigo graphite with persimmon accents.",
    is_dark: true,
    paper: "#191c24",
    surface: "#232733",
    ink: "#e8ebf2",
    red: "#f2895a",
    red_hover: "#dc6b38",
    muted: "#9ca5b5",
    line: "#363c4b",
    focus: "#8ab4ff",
    reader_bar_bg: "#11131a",
    reader_bar_fg: "#e8ebf2",
  },
];

export const BUILTIN_READER_BACKGROUNDS: ReaderBackgroundSpec[] = [
  {
    id: "theme_default",
    name_es: "Según tema activo",
    name_en: "Match active theme",
    description_es: "Usa el fondo principal de la paleta editorial elegida.",
    description_en: "Uses the main canvas color of the active editorial palette.",
    css_value: "var(--paper)",
    is_dark: false,
    has_pattern: false,
  },
  {
    id: "pure_paper",
    name_es: "Papel Puro",
    name_en: "Pure Paper",
    description_es: "Fondo claro de papel manga para lectura diurna.",
    description_en: "Clean manga paper canvas for daytime reading.",
    css_value: "#f8f7f1",
    is_dark: false,
    has_pattern: false,
  },
  {
    id: "warm_sepia",
    name_es: "Sepia Suave",
    name_en: "Warm Sepia",
    description_es: "Papel cálido de volumen impreso que reduce el deslumbramiento.",
    description_en: "Warm printed volume backdrop that softens glare.",
    css_value: "#f4ecd8",
    is_dark: false,
    has_pattern: false,
  },
  {
    id: "soft_gray",
    name_es: "Gris Neutro",
    name_en: "Soft Gray",
    description_es: "Gris editorial tenue para resaltar los márgenes blancos de la página.",
    description_en: "Neutral editorial gray that frames white manga margins cleanly.",
    css_value: "#e6e5de",
    is_dark: false,
    has_pattern: false,
  },
  {
    id: "matte_ink",
    name_es: "Tinta Mate",
    name_en: "Matte Ink",
    description_es: "Fondo oscuro suave sin reflejos intensos.",
    description_en: "Low-glare matte dark canvas.",
    css_value: "#191918",
    is_dark: true,
    has_pattern: false,
  },
  {
    id: "pitch_black",
    name_es: "Negro Absoluto",
    name_en: "Pitch Black",
    description_es: "Contraste máximo en pantallas OLED o habitaciones a oscuras.",
    description_en: "Maximum contrast for OLED displays and dark rooms.",
    css_value: "#090909",
    is_dark: true,
    has_pattern: false,
  },
  {
    id: "subtle_screentone",
    name_es: "Trama Screentone",
    name_en: "Subtle Screentone",
    description_es: "Patrón sutil de puntos de imprenta manga alrededor de las viñetas.",
    description_en: "Subtle manga print halftone dot pattern framing the page.",
    css_value:
      "radial-gradient(rgba(25, 25, 24, 0.08) 1px, transparent 1.2px) 0 0 / 8px 8px, var(--paper)",
    is_dark: false,
    has_pattern: true,
  },
];

export function getPaletteSpec(
  paletteId: MangoraAppearanceConfig["palette"],
  catalog: PaletteSpec[] = BUILTIN_PALETTES,
): PaletteSpec {
  return catalog.find((p) => p.id === paletteId) ?? BUILTIN_PALETTES[0];
}

export function getReaderBackgroundClass(
  background: MangoraAppearanceConfig["reader_background"],
): string {
  return `mangora-reader-canvas mangora-reader-bg--${background}`;
}

/**
 * Applies appearance tokens and data attributes live to `document.documentElement`
 * (or any explicit container element).
 */
export function applyAppearanceToDocument(
  config: MangoraAppearanceConfig,
  target?: HTMLElement | null,
  catalog: PaletteSpec[] = BUILTIN_PALETTES,
  forceApply = false,
): void {
  const el = target ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!el) return;

  el.dataset.mangoraLibraryDensity = config.library_density;
  el.dataset.mangoraExploreDensity = config.explore_density;
  el.dataset.mangoraLibraryView = config.library_view_mode;
  el.dataset.mangoraReaderBg = config.reader_background;
  el.dataset.mangoraScreentone = config.show_screentone_accents ? "true" : "false";

  if (!forceApply && el.dataset.mangoraMode === "anime") {
    return;
  }

  const spec = getPaletteSpec(config.palette, catalog);
  el.dataset.theme = spec.is_dark ? "ink" : "paper";
  el.dataset.mangoraPalette = config.palette;

  el.style.setProperty("--paper", spec.paper);
  el.style.setProperty("--surface", spec.surface);
  el.style.setProperty("--surface-elevated", spec.is_dark ? spec.surface : "#ffffff");
  el.style.setProperty("--ink", spec.ink);
  el.style.setProperty("--red", spec.red);
  el.style.setProperty("--red-hover", spec.red_hover);
  el.style.setProperty("--red-text", spec.red);
  el.style.setProperty("--muted", spec.muted);
  el.style.setProperty("--line", spec.line);
  el.style.setProperty("--focus-ring", spec.focus);
  el.style.setProperty("--reader-bar-bg", spec.reader_bar_bg);
  el.style.setProperty("--reader-bar-fg", spec.reader_bar_fg);
  el.style.setProperty("--bar-bg", spec.reader_bar_bg);
  el.style.setProperty("--bar-fg", spec.reader_bar_fg);
  el.style.setProperty("--bar-accent", "#ff8a76");
  el.style.setProperty("--shadow-color", spec.is_dark ? "#000000" : spec.ink);
  el.style.setProperty("--button-fg", spec.is_dark ? spec.paper : "#ffffff");
  el.style.removeProperty("--anime-accent-secondary");
  el.style.removeProperty("--anime-accent-tertiary");
  el.style.colorScheme = spec.is_dark ? "dark" : "light";

  if (typeof document !== "undefined") {
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", spec.paper);
    }
  }
}

export function applyMediaModeToDocument(
  mediaMode: MediaMode,
  animeTheme: AnimeTheme,
  mangaConfig: MangoraAppearanceConfig,
  mangaCatalog: PaletteSpec[] = BUILTIN_PALETTES,
  target?: HTMLElement | null,
): void {
  const el = target ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!el) return;

  el.dataset.mangoraMode = mediaMode;
  el.dataset.animeTheme = animeTheme;

  if (mediaMode === "manga") {
    applyAppearanceToDocument(mangaConfig, el, mangaCatalog, true);
    return;
  }

  const spec = ANIME_THEME_SPECS[animeTheme] ?? ANIME_THEME_SPECS.edgerunners;
  el.dataset.theme = spec.is_dark ? "ink" : "paper";
  el.style.setProperty("--paper", spec.paper);
  el.style.setProperty("--surface", spec.surface);
  el.style.setProperty("--surface-elevated", spec.surface_elevated);
  el.style.setProperty("--ink", spec.ink);
  el.style.setProperty("--red", spec.red);
  el.style.setProperty("--red-hover", spec.red_hover);
  el.style.setProperty("--red-text", spec.red_text);
  el.style.setProperty("--muted", spec.muted);
  el.style.setProperty("--line", spec.line);
  el.style.setProperty("--focus-ring", spec.focus);
  el.style.setProperty("--reader-bar-bg", spec.bar_bg);
  el.style.setProperty("--reader-bar-fg", spec.bar_fg);
  el.style.setProperty("--bar-bg", spec.bar_bg);
  el.style.setProperty("--bar-fg", spec.bar_fg);
  el.style.setProperty("--bar-accent", spec.bar_accent);
  el.style.setProperty("--shadow-color", spec.shadow_color);
  el.style.setProperty("--button-fg", "#ffffff");
  el.style.setProperty("--anime-accent-secondary", spec.accent_secondary);
  el.style.setProperty("--anime-accent-tertiary", spec.accent_tertiary);
  el.style.colorScheme = spec.is_dark ? "dark" : "light";

  if (typeof document !== "undefined") {
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", spec.paper);
    }
  }
}

export interface Hito5Labels {
  appearanceEyebrow: string;
  appearanceHeadingPrefix: string;
  appearanceHeadingAccent: string;
  appearanceSubtitle: string;
  paletteSection: string;
  librarySection: string;
  exploreSection: string;
  readerSection: string;
  screentoneToggle: string;
  screentoneHelp: string;
  resetDefaults: string;
  densityLabel: string;
  densityCompact: string;
  densityComfortable: string;
  densitySpacious: string;
  viewModeLabel: string;
  viewGrid: string;
  viewList: string;
  sortLabel: string;
  librarySortOptions: Record<MangoraAppearanceConfig["library_sort"], string>;
  exploreSortOptions: Record<MangoraAppearanceConfig["explore_sort"], string>;
  metricsEyebrow: string;
  metricsHeadingPrefix: string;
  metricsHeadingAccent: string;
  metricsPrivacyBadge: string;
  refreshStats: string;
  exportPng: string;
  exportSvg: string;
  aliasPlaceholder: string;
  aliasLabel: string;
  chaptersReadLabel: string;
  totalPagesLabel: string;
  readingTimeLabel: string;
  streakLabel: string;
  librarySummaryLabel: string;
  topGenresTitle: string;
  topSeriesTitle: string;
  providersTitle: string;
  activity14DaysTitle: string;
  cardPreviewTitle: string;
  emptyGenres: string;
  emptySeries: string;
  savingText: string;
  savedText: string;
}

const LABELS_ES: Hito5Labels = {
  appearanceEyebrow: "Edición Visual",
  appearanceHeadingPrefix: "Personaliza tu lectura,",
  appearanceHeadingAccent: "a tu estilo.",
  appearanceSubtitle:
    "Elige paletas inspiradas en papel manga y tinta, ajusta la densidad de tarjetas y define fondos suaves para leer sin fatiga.",
  paletteSection: "Paleta editorial",
  librarySection: "Visualización de Biblioteca",
  exploreSection: "Visualización de Explorar",
  readerSection: "Fondo sutil del lector",
  screentoneToggle: "Mostrar tramas screentone en tarjetas destacadas",
  screentoneHelp: "Añade la retícula de puntos rojos editorial heredada de la web oficial.",
  resetDefaults: "Restablecer estilo clásico",
  densityLabel: "Densidad",
  densityCompact: "Compacta",
  densityComfortable: "Equilibrada",
  densitySpacious: "Amplia",
  viewModeLabel: "Vista",
  viewGrid: "Cuadrícula",
  viewList: "Lista",
  sortLabel: "Orden",
  librarySortOptions: {
    last_read: "Última lectura",
    title_asc: "Título (A–Z)",
    title_desc: "Título (Z–A)",
    chapters_read_desc: "Más capítulos leídos",
    date_added_desc: "Añadidos recientemente",
    favorites_first: "Favoritos primero",
  },
  exploreSortOptions: {
    relevance: "Relevancia del catálogo",
    title_asc: "Título (A–Z)",
    title_desc: "Título (Z–A)",
    status_ongoing_first: "En emisión primero",
  },
  metricsEyebrow: "Métricas Personales · 100 % Local",
  metricsHeadingPrefix: "Tu bitácora,",
  metricsHeadingAccent: "en cifras.",
  metricsPrivacyBadge: "100 % PRIVADO EN ESTE EQUIPO · CERO TELEMETRÍA",
  refreshStats: "Actualizar",
  exportPng: "Exportar tarjeta PNG",
  exportSvg: "Exportar SVG",
  aliasLabel: "Firma / Alias opcional en la tarjeta",
  aliasPlaceholder: "Ej. Lector de domingo",
  chaptersReadLabel: "Capítulos leídos",
  totalPagesLabel: "Páginas totales leídas",
  readingTimeLabel: "Tiempo estimado",
  streakLabel: "Racha de días",
  librarySummaryLabel: "Series activas",
  topGenresTitle: "Géneros más leídos",
  topSeriesTitle: "Series con más capítulos leídos",
  providersTitle: "Fuentes en tu biblioteca",
  activity14DaysTitle: "Actividad de los últimos 14 días",
  cardPreviewTitle: "Tarjeta editorial lista para compartir",
  emptyGenres: "Abre o guarda fichas con géneros para ver aquí tu perfil por temática.",
  emptySeries: "Todavía no hay capítulos leídos registrados en tu historial local.",
  savingText: "Guardando…",
  savedText: "Guardado en config.toml",
};

const LABELS_EN: Hito5Labels = {
  appearanceEyebrow: "Visual Customization",
  appearanceHeadingPrefix: "Tailor your reading,",
  appearanceHeadingAccent: "in paper & ink.",
  appearanceSubtitle:
    "Switch between editorial paper palettes, tune card density in Library and Explore, and pick subtle backgrounds for the HD reader.",
  paletteSection: "Editorial palette",
  librarySection: "Library layout",
  exploreSection: "Explore layout",
  readerSection: "Subtle reader canvas",
  screentoneToggle: "Enable editorial screentone dot accents",
  screentoneHelp: "Adds the halftone red dot backdrop inherited from the official landing page.",
  resetDefaults: "Reset to Classic Paper",
  densityLabel: "Density",
  densityCompact: "Compact",
  densityComfortable: "Comfortable",
  densitySpacious: "Spacious",
  viewModeLabel: "View",
  viewGrid: "Grid",
  viewList: "List",
  sortLabel: "Sort",
  librarySortOptions: {
    last_read: "Last read",
    title_asc: "Title (A–Z)",
    title_desc: "Title (Z–A)",
    chapters_read_desc: "Most chapters read",
    date_added_desc: "Recently added",
    favorites_first: "Favorites first",
  },
  exploreSortOptions: {
    relevance: "Catalog relevance",
    title_asc: "Title (A–Z)",
    title_desc: "Title (Z–A)",
    status_ongoing_first: "Ongoing first",
  },
  metricsEyebrow: "Personal Metrics · 100 % Local",
  metricsHeadingPrefix: "Your reading log,",
  metricsHeadingAccent: "by the numbers.",
  metricsPrivacyBadge: "100 % ON-DEVICE PRIVATE · ZERO TELEMETRY",
  refreshStats: "Refresh",
  exportPng: "Export PNG card",
  exportSvg: "Export SVG",
  aliasLabel: "Optional reader alias on card",
  aliasPlaceholder: "e.g. Weekend Reader",
  chaptersReadLabel: "Chapters read",
  totalPagesLabel: "Total pages read",
  readingTimeLabel: "Estimated time",
  streakLabel: "Reading streak",
  librarySummaryLabel: "Active series",
  topGenresTitle: "Most read genres",
  topSeriesTitle: "Top read series",
  providersTitle: "Sources in your library",
  activity14DaysTitle: "Last 14 days activity",
  cardPreviewTitle: "Shareable editorial summary card",
  emptyGenres: "Open or tag series with genres to see your thematic breakdown here.",
  emptySeries: "No read chapters recorded in your local SQLite history yet.",
  savingText: "Saving…",
  savedText: "Saved to config.toml",
};

export function getHito5Labels(language: UiLanguage = "es"): Hito5Labels {
  return language === "en" ? LABELS_EN : LABELS_ES;
}

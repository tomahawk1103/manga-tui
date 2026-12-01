use std::collections::HashSet;
use std::path::PathBuf;
use std::process::Child;
use std::str::FromStr;
use std::sync::Arc;

use anime_core::provider::animeav1::AnimeAv1Provider;
use anime_core::provider::jkanime::JkAnimeProvider;
use anime_core::{
    AnimeDetails, AnimeEpisode, AnimeEpisodesPage, AnimeError, AnimeHomeFeed, AnimePlaybackServer, AnimeProvider, AnimeProviders,
    AnimeSearchResult, AnimeStatus, AnimeSummary, AnimeType, AnimeVariant, ExternalPlayer, ExternalPlayerLauncher, PlaybackHistory,
    PlaybackProgress, VideoMirror, build_default_http_client,
};
use manga_core::backend::database::Database;
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use tauri::State;
use tokio::sync::Mutex;

use crate::state::{AnimePreferencesPayload, AppState, InitialAppState};

const DEFAULT_WATCHED_PERCENT: u8 = 85;

#[derive(Clone)]
enum ProviderClient {
    AnimeAv1(AnimeAv1Provider),
    JkAnime(JkAnimeProvider),
}

macro_rules! dispatch_provider {
    ($self:expr, $method:ident($($arg:expr),*)) => {
        match $self {
            ProviderClient::AnimeAv1(provider) => provider.$method($($arg),*).await,
            ProviderClient::JkAnime(provider) => provider.$method($($arg),*).await,
        }
    };
}

impl ProviderClient {
    fn new(kind: AnimeProviders) -> Result<Self, AnimeError> {
        let client = build_default_http_client()?;
        Ok(match kind {
            AnimeProviders::AnimeAv1 => Self::AnimeAv1(AnimeAv1Provider::new(client)),
            AnimeProviders::JkAnime => Self::JkAnime(JkAnimeProvider::new(client)),
        })
    }
}

impl AnimeProvider for ProviderClient {
    fn kind(&self) -> AnimeProviders {
        match self {
            Self::AnimeAv1(_) => AnimeProviders::AnimeAv1,
            Self::JkAnime(_) => AnimeProviders::JkAnime,
        }
    }

    async fn get_home_feed(&self) -> Result<AnimeHomeFeed, AnimeError> {
        dispatch_provider!(self, get_home_feed())
    }

    async fn search(&self, query: &str, page: u32) -> Result<AnimeSearchResult, AnimeError> {
        dispatch_provider!(self, search(query, page))
    }

    async fn get_details(&self, slug: &str) -> Result<AnimeDetails, AnimeError> {
        dispatch_provider!(self, get_details(slug))
    }

    async fn get_episodes(&self, details: &AnimeDetails, page: u32) -> Result<AnimeEpisodesPage, AnimeError> {
        dispatch_provider!(self, get_episodes(details, page))
    }

    async fn get_episode_mirrors(&self, slug: &str, number: &str) -> Result<Vec<VideoMirror>, AnimeError> {
        dispatch_provider!(self, get_episode_mirrors(slug, number))
    }
}

pub struct ActiveAnimePlayback {
    server: AnimePlaybackServer,
    slug: String,
    owner_provider: AnimeProviders,
    source_provider: AnimeProviders,
    external_child: Option<Child>,
}

#[derive(Default)]
pub struct AnimePlaybackStore {
    active: Mutex<Option<ActiveAnimePlayback>>,
}

impl AnimePlaybackStore {
    pub fn new() -> Self {
        Self::default()
    }
}

struct SqliteAnimeHistory {
    db_path: PathBuf,
    anime: AnimeDetails,
    watched_percent: u8,
}

fn open_anime_db(db_path: &PathBuf) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Could not create database folder: {e}"))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("Could not open SQLite database: {e}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;",
    )
    .map_err(|e| format!("Could not configure SQLite connection: {e}"))?;
    Database::new(&conn)
        .setup()
        .map_err(|e| format!("Could not initialize database schema: {e}"))?;
    Ok(conn)
}

impl PlaybackHistory for SqliteAnimeHistory {
    fn load(&self) -> Result<std::collections::HashMap<String, PlaybackProgress>, AnimeError> {
        let conn = open_anime_db(&self.db_path).map_err(AnimeError::Persistence)?;
        let episodes = Database::new(&conn)
            .anime_episode_history(self.anime.provider, &self.anime.slug)
            .map_err(|e| AnimeError::Persistence(e.to_string()))?;
        Ok(episodes
            .into_iter()
            .map(|ep| {
                (ep.episode_number, PlaybackProgress {
                    position_seconds: f64::from(ep.progress_seconds),
                    duration_seconds: f64::from(ep.duration_seconds),
                })
            })
            .collect())
    }

    fn save(&self, episode: &AnimeEpisode, progress: &PlaybackProgress) -> Result<(), AnimeError> {
        let conn = open_anime_db(&self.db_path).map_err(AnimeError::Persistence)?;
        Database::new(&conn)
            .save_anime_progress(&self.anime, episode, progress, self.watched_percent)
            .map_err(|e| AnimeError::Persistence(e.to_string()))
    }
}

fn parse_anime_provider(raw: &str) -> Result<AnimeProviders, String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    match trimmed.as_str() {
        "animeav1" => Ok(AnimeProviders::AnimeAv1),
        "jkanime" => Ok(AnimeProviders::JkAnime),
        other => AnimeProviders::from_str(other).map_err(|_| format!("Unsupported anime provider: '{raw}'")),
    }
}

fn parse_anime_variant(raw: Option<&str>) -> AnimeVariant {
    match raw.unwrap_or("sub").trim().to_ascii_lowercase().as_str() {
        "dub" => AnimeVariant::Dub,
        _ => AnimeVariant::Sub,
    }
}

fn parse_anime_status(raw: Option<&str>) -> AnimeStatus {
    match raw.unwrap_or("").trim().to_ascii_lowercase().as_str() {
        "ongoing" | "en emision" | "en emisión" => AnimeStatus::Ongoing,
        "completed" | "finalizado" => AnimeStatus::Completed,
        "upcoming" | "proximamente" | "próximamente" => AnimeStatus::Upcoming,
        _ => AnimeStatus::Unknown,
    }
}

fn provider_label(provider: AnimeProviders) -> &'static str {
    match provider {
        AnimeProviders::AnimeAv1 => "AnimeAV1",
        AnimeProviders::JkAnime => "JKAnime",
    }
}

fn sort_episodes(episodes: &mut Vec<AnimeEpisode>) {
    episodes.sort_by(|left, right| {
        match (left.number.parse::<f64>(), right.number.parse::<f64>()) {
            (Ok(l), Ok(r)) => l.total_cmp(&r),
            (Ok(_), Err(_)) => std::cmp::Ordering::Less,
            (Err(_), Ok(_)) => std::cmp::Ordering::Greater,
            _ => left.number.cmp(&right.number),
        }
        .then_with(|| left.number.cmp(&right.number))
    });
    episodes.dedup_by(|left, right| left.number == right.number);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeLibraryItemDto {
    pub slug: String,
    pub title: String,
    pub provider: String,
    pub provider_label: String,
    pub cover_url: Option<String>,
    pub status: Option<String>,
    pub is_favorite: bool,
    pub last_watched_at: Option<String>,
    pub last_episode_number: Option<String>,
    pub progress_seconds: u32,
    pub duration_seconds: u32,
    pub watched_episodes_count: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeOverviewDto {
    pub continue_watching: Vec<AnimeLibraryItemDto>,
    pub favorites: Vec<AnimeLibraryItemDto>,
    pub recent_history: Vec<AnimeLibraryItemDto>,
    pub total_favorites: u32,
    pub total_watched_episodes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeSummaryDto {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub synopsis: Option<String>,
    pub cover_url: Option<String>,
    pub anime_type: String,
    pub status: String,
    pub provider: String,
    pub provider_label: String,
    pub is_favorite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeRecentEpisodeDto {
    pub anime_id: String,
    pub slug: String,
    pub anime_title: String,
    pub episode_number: String,
    pub aired_label: Option<String>,
    pub cover_url: Option<String>,
    pub provider: String,
    pub provider_label: String,
    pub is_favorite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeHomeFeedDto {
    pub provider: String,
    pub provider_label: String,
    pub recent_episodes: Vec<AnimeRecentEpisodeDto>,
    pub recommendations: Vec<AnimeSummaryDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeSearchResultDto {
    pub provider: String,
    pub items: Vec<AnimeSummaryDto>,
    pub current_page: u32,
    pub total_pages: u32,
    pub total_records: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeEpisodeDto {
    pub id: Option<String>,
    pub number: String,
    pub title: Option<String>,
    pub thumbnail_url: Option<String>,
    pub aired_at: Option<String>,
    pub is_watched: bool,
    pub progress_seconds: u32,
    pub duration_seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeDetailsDto {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub synopsis: String,
    pub cover_url: Option<String>,
    pub genres: Vec<String>,
    pub status: String,
    pub anime_type: String,
    pub score: Option<f32>,
    pub mal_id: Option<u64>,
    pub episodes_count: Option<u32>,
    pub provider: String,
    pub provider_label: String,
    pub is_favorite: bool,
    pub watched_count: u32,
    pub next_episode_number: Option<String>,
    pub episodes: Vec<AnimeEpisodeDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleAnimeFavoritePayload {
    pub provider: String,
    pub slug: String,
    pub title: String,
    pub cover_url: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleAnimeFavoriteResult {
    pub is_favorite: bool,
    pub overview: AnimeOverviewDto,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleAnimeEpisodeWatchedPayload {
    pub provider: String,
    pub slug: String,
    pub title: String,
    pub cover_url: Option<String>,
    pub status: Option<String>,
    pub episode_number: String,
    pub episode_id: Option<String>,
    pub watched: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleAnimeEpisodeWatchedResult {
    pub is_watched: bool,
    pub overview: AnimeOverviewDto,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartAnimePlaybackRequest {
    pub provider: String,
    pub slug: String,
    pub episode_number: Option<String>,
    pub preferred_variant: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAnimeProgressPayload {
    pub generation: u64,
    pub episode_number: String,
    pub position_seconds: f64,
    pub duration_seconds: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeMirrorDto {
    pub index: usize,
    pub name: String,
    pub variant: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimePlaybackSnapshotDto {
    pub title: String,
    pub slug: String,
    pub cover_url: Option<String>,
    pub synopsis: String,
    pub genres: Vec<String>,
    pub status: String,
    pub anime_type: String,
    pub score: Option<f32>,
    pub owner_provider: String,
    pub source_provider: String,
    pub source_provider_label: String,
    pub episode_index: usize,
    pub episode_number: String,
    pub episodes: Vec<AnimeEpisode>,
    pub mirrors: Vec<AnimeMirrorDto>,
    pub mirror_index: usize,
    pub generation: u64,
    pub kind: String,
    pub stream_url: String,
    pub watch_url: String,
    pub hls_script_url: String,
    pub position_seconds: f64,
    pub duration_seconds: f64,
    pub all_progress: std::collections::HashMap<String, PlaybackProgress>,
}

fn map_summary(summary: AnimeSummary, favorites: &HashSet<String>) -> AnimeSummaryDto {
    let is_favorite = favorites.contains(&summary.slug);
    AnimeSummaryDto {
        id: summary.id,
        slug: summary.slug,
        title: summary.title,
        synopsis: summary.synopsis,
        cover_url: summary.cover_url,
        anime_type: summary.anime_type.to_string(),
        status: summary.status.to_string(),
        provider: summary.provider.as_id().to_string(),
        provider_label: provider_label(summary.provider).to_string(),
        is_favorite,
    }
}

pub(crate) fn query_anime_overview_in_conn(
    conn: &Connection,
    provider_filter: Option<AnimeProviders>,
) -> Result<AnimeOverviewDto, String> {
    let db = Database::new(conn);
    let providers: Vec<AnimeProviders> = match provider_filter {
        Some(p) => vec![p],
        None => vec![AnimeProviders::AnimeAv1, AnimeProviders::JkAnime],
    };

    let mut recent_history = Vec::new();
    let mut favorites = Vec::new();

    for prov in &providers {
        let hist_entries = db.anime_history(*prov, false).map_err(|e| e.to_string())?;
        for entry in hist_entries {
            recent_history.push(enrich_library_entry(conn, *prov, entry)?);
        }
        let fav_entries = db.anime_history(*prov, true).map_err(|e| e.to_string())?;
        for entry in fav_entries {
            favorites.push(enrich_library_entry(conn, *prov, entry)?);
        }
    }

    recent_history.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at));
    favorites.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at).then_with(|| a.title.cmp(&b.title)));

    let continue_watching: Vec<AnimeLibraryItemDto> = recent_history.iter().take(12).cloned().collect();
    let total_favorites = favorites.len() as u32;
    let total_watched_episodes: u32 = conn
        .query_row("SELECT COUNT(*) FROM anime_episodes WHERE is_watched = 1", [], |row| row.get(0))
        .unwrap_or(0);

    Ok(AnimeOverviewDto {
        continue_watching,
        favorites,
        recent_history,
        total_favorites,
        total_watched_episodes,
    })
}

fn enrich_library_entry(
    conn: &Connection,
    provider: AnimeProviders,
    entry: manga_core::backend::anime_history::AnimeHistoryEntry,
) -> Result<AnimeLibraryItemDto, String> {
    let (last_ep, prog_sec, dur_sec): (Option<String>, u32, u32) = conn
        .query_row(
            "SELECT ae.episode_number, ae.progress_seconds, ae.duration_seconds
             FROM anime_episodes ae
             JOIN animes a ON a.id = ae.anime_id
             WHERE a.provider = ?1 AND a.slug = ?2
             ORDER BY COALESCE(ae.last_watched_at, '') DESC, ae.id DESC
             LIMIT 1",
            params![provider.as_id(), entry.slug],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap_or((None, 0, 0));

    let watched_episodes_count: u32 = conn
        .query_row(
            "SELECT COUNT(*)
             FROM anime_episodes ae
             JOIN animes a ON a.id = ae.anime_id
             WHERE a.provider = ?1 AND a.slug = ?2 AND ae.is_watched = 1",
            params![provider.as_id(), entry.slug],
            |row| row.get(0),
        )
        .unwrap_or(0);

    Ok(AnimeLibraryItemDto {
        slug: entry.slug,
        title: entry.title,
        provider: provider.as_id().to_string(),
        provider_label: provider_label(provider).to_string(),
        cover_url: entry.cover_url,
        status: entry.status,
        is_favorite: entry.is_favorite,
        last_watched_at: entry.last_watched_at,
        last_episode_number: last_ep,
        progress_seconds: prog_sec,
        duration_seconds: dur_sec,
        watched_episodes_count,
    })
}

fn build_snapshot_dto(
    raw: &serde_json::Value,
    slug: &str,
    owner_provider: AnimeProviders,
    source_provider: AnimeProviders,
) -> Result<AnimePlaybackSnapshotDto, String> {
    let title = raw.get("title").and_then(|v| v.as_str()).unwrap_or("Anime").to_string();
    let cover_url = raw.get("cover_url").and_then(|v| v.as_str()).map(|s| s.to_string());
    let synopsis = raw.get("synopsis").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    let genres: Vec<String> = raw.get("genres").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
    let status = raw.get("status").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
    let anime_type = raw.get("anime_type").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
    let score = raw.get("score").and_then(|v| v.as_f64()).map(|s| s as f32);
    let episodes: Vec<AnimeEpisode> = raw
        .get("episodes")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();
    let episode_index = raw.get("episode").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let episode_number = episodes.get(episode_index).map(|ep| ep.number.clone()).unwrap_or_else(|| "1".to_string());
    let raw_mirrors = raw.get("mirrors").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mirrors = raw_mirrors
        .into_iter()
        .enumerate()
        .map(|(index, item)| AnimeMirrorDto {
            index,
            name: item.get("name").and_then(|v| v.as_str()).unwrap_or("Server").to_string(),
            variant: item.get("variant").and_then(|v| v.as_str()).unwrap_or("SUB").to_string(),
        })
        .collect();
    let mirror_index = raw.get("mirror").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let generation = raw.get("generation").and_then(|v| v.as_u64()).unwrap_or(0);
    let kind = raw.get("kind").and_then(|v| v.as_str()).unwrap_or("Hls").to_string();
    let stream_url = raw.get("stream_url").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    let watch_url = raw.get("watch_url").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    let hls_script_url = raw.get("hls_script_url").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    let progress: PlaybackProgress = raw
        .get("progress")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();
    let all_progress: std::collections::HashMap<String, PlaybackProgress> = raw
        .get("all_progress")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();

    Ok(AnimePlaybackSnapshotDto {
        title,
        slug: slug.to_string(),
        cover_url,
        synopsis,
        genres,
        status,
        anime_type,
        score,
        owner_provider: owner_provider.as_id().to_string(),
        source_provider: source_provider.as_id().to_string(),
        source_provider_label: provider_label(source_provider).to_string(),
        episode_index,
        episode_number,
        episodes,
        mirrors,
        mirror_index,
        generation,
        kind,
        stream_url,
        watch_url,
        hls_script_url,
        position_seconds: progress.position_seconds,
        duration_seconds: progress.duration_seconds,
        all_progress,
    })
}

fn title_key(title: &str) -> String {
    title.split_whitespace().map(str::to_lowercase).collect::<Vec<_>>().join(" ")
}

fn unique_title<'a>(title: &str, candidates: &'a [AnimeSummary]) -> Option<&'a AnimeSummary> {
    let key = title_key(title);
    let mut matches = candidates.iter().filter(|candidate| title_key(&candidate.title) == key);
    let first = matches.next()?;
    matches.all(|candidate| candidate.slug == first.slug).then_some(first)
}

#[tauri::command]
pub async fn anime_get_overview(state: State<'_, AppState>, provider: Option<String>) -> Result<AnimeOverviewDto, String> {
    let db_path = state.db_path()?;
    let filter = match provider
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        Some(raw) => Some(parse_anime_provider(raw)?),
        None => None,
    };
    tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        query_anime_overview_in_conn(&conn, filter)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn anime_get_home_feed(state: State<'_, AppState>, provider: Option<String>) -> Result<AnimeHomeFeedDto, String> {
    let prov = match provider.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => parse_anime_provider(raw)?,
        None => parse_anime_provider(&state.snapshot()?.anime_provider).unwrap_or(AnimeProviders::AnimeAv1),
    };
    let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
    let feed = client.get_home_feed().await.map_err(|e| e.to_string())?;
    let db_path = state.db_path()?;
    let fav_slugs: HashSet<String> = tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let entries = Database::new(&conn).anime_history(prov, true).map_err(|e| e.to_string())?;
        Ok::<HashSet<String>, String>(entries.into_iter().map(|e| e.slug).collect())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(AnimeHomeFeedDto {
        provider: prov.as_id().to_string(),
        provider_label: provider_label(prov).to_string(),
        recent_episodes: feed
            .recent_episodes
            .into_iter()
            .map(|ep| {
                let is_favorite = fav_slugs.contains(&ep.slug);
                AnimeRecentEpisodeDto {
                    anime_id: ep.anime_id,
                    slug: ep.slug,
                    anime_title: ep.anime_title,
                    episode_number: ep.episode_number,
                    aired_label: ep.aired_label,
                    cover_url: ep.cover_url,
                    provider: ep.provider.as_id().to_string(),
                    provider_label: provider_label(ep.provider).to_string(),
                    is_favorite,
                }
            })
            .collect(),
        recommendations: feed.recommendations.into_iter().map(|summary| map_summary(summary, &fav_slugs)).collect(),
    })
}

#[tauri::command]
pub async fn anime_search_catalog(
    state: State<'_, AppState>,
    provider: String,
    query: String,
    page: u32,
) -> Result<AnimeSearchResultDto, String> {
    let prov = parse_anime_provider(&provider)?;
    let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
    let res = client.search(&query, page.max(1)).await.map_err(|e| e.to_string())?;
    let db_path = state.db_path()?;
    let fav_slugs: HashSet<String> = tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let entries = Database::new(&conn).anime_history(prov, true).map_err(|e| e.to_string())?;
        Ok::<HashSet<String>, String>(entries.into_iter().map(|e| e.slug).collect())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(AnimeSearchResultDto {
        provider: prov.as_id().to_string(),
        items: res.items.into_iter().map(|item| map_summary(item, &fav_slugs)).collect(),
        current_page: res.current_page,
        total_pages: res.total_pages,
        total_records: res.total_records,
    })
}

#[tauri::command]
pub async fn anime_get_details(state: State<'_, AppState>, provider: String, slug: String) -> Result<AnimeDetailsDto, String> {
    let prov = parse_anime_provider(&provider)?;
    let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
    let details = client.get_details(&slug).await.map_err(|e| e.to_string())?;
    let first_page = client.get_episodes(&details, 1).await.map_err(|e| e.to_string())?;
    let mut episodes = first_page.episodes;
    for page in 2..=first_page.total_pages {
        let next_page = client.get_episodes(&details, page).await.map_err(|e| e.to_string())?;
        episodes.extend(next_page.episodes);
    }
    if episodes.is_empty() && !details.episodes.is_empty() {
        episodes = details.episodes.clone();
    }
    sort_episodes(&mut episodes);

    let db_path = state.db_path()?;
    let slug_for_db = details.slug.clone();
    let (history, is_favorite) = tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let db = Database::new(&conn);
        let hist = db.anime_episode_history(prov, &slug_for_db).map_err(|e| e.to_string())?;
        let fav = db.is_anime_favorite(prov, &slug_for_db).map_err(|e| e.to_string())?;
        Ok::<_, String>((hist, fav))
    })
    .await
    .map_err(|e| e.to_string())??;

    let hist_map: std::collections::HashMap<String, _> = history.into_iter().map(|h| (h.episode_number.clone(), h)).collect();

    let mut watched_count = 0u32;
    let mut mapped_episodes = Vec::with_capacity(episodes.len());
    for ep in episodes {
        let h = hist_map.get(&ep.number);
        let is_watched = h.is_some_and(|item| item.is_watched);
        if is_watched {
            watched_count += 1;
        }
        mapped_episodes.push(AnimeEpisodeDto {
            id: ep.id,
            number: ep.number,
            title: ep.title,
            thumbnail_url: ep.thumbnail_url,
            aired_at: ep.aired_at,
            is_watched,
            progress_seconds: h.map_or(0, |item| item.progress_seconds),
            duration_seconds: h.map_or(0, |item| item.duration_seconds),
        });
    }

    let next_episode_number = mapped_episodes
        .iter()
        .find(|ep| !ep.is_watched)
        .or_else(|| mapped_episodes.first())
        .map(|ep| ep.number.clone());

    Ok(AnimeDetailsDto {
        id: details.id,
        slug: details.slug,
        title: details.title,
        synopsis: details.synopsis,
        cover_url: details.cover_url,
        genres: details.genres,
        status: details.status.to_string(),
        anime_type: details.anime_type.to_string(),
        score: details.score,
        mal_id: details.mal_id,
        episodes_count: details.episodes_count,
        provider: prov.as_id().to_string(),
        provider_label: provider_label(prov).to_string(),
        is_favorite,
        watched_count,
        next_episode_number,
        episodes: mapped_episodes,
    })
}

#[tauri::command]
pub async fn anime_toggle_favorite(
    state: State<'_, AppState>,
    payload: ToggleAnimeFavoritePayload,
) -> Result<ToggleAnimeFavoriteResult, String> {
    let prov = parse_anime_provider(&payload.provider)?;
    let db_path = state.db_path()?;
    tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let db = Database::new(&conn);
        let current = db.is_anime_favorite(prov, &payload.slug).map_err(|e| e.to_string())?;
        let next = !current;
        let anime = AnimeDetails {
            id: payload.slug.clone(),
            slug: payload.slug,
            title: payload.title,
            synopsis: String::new(),
            cover_url: payload.cover_url,
            genres: Vec::new(),
            status: parse_anime_status(payload.status.as_deref()),
            anime_type: AnimeType::Unknown,
            score: None,
            mal_id: None,
            episodes_count: None,
            provider: prov,
            episodes: Vec::new(),
            csrf_token: None,
        };
        db.set_anime_favorite(&anime, next).map_err(|e| e.to_string())?;
        let overview = query_anime_overview_in_conn(&conn, None)?;
        Ok(ToggleAnimeFavoriteResult {
            is_favorite: next,
            overview,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn anime_toggle_episode_watched(
    state: State<'_, AppState>,
    payload: ToggleAnimeEpisodeWatchedPayload,
) -> Result<ToggleAnimeEpisodeWatchedResult, String> {
    let prov = parse_anime_provider(&payload.provider)?;
    let db_path = state.db_path()?;
    tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let db = Database::new(&conn);
        let next = match payload.watched {
            Some(explicit) => explicit,
            None => {
                let hist = db.anime_episode_history(prov, &payload.slug).map_err(|e| e.to_string())?;
                !hist
                    .iter()
                    .find(|ep| ep.episode_number == payload.episode_number)
                    .is_some_and(|ep| ep.is_watched)
            },
        };
        let anime = AnimeDetails {
            id: payload.slug.clone(),
            slug: payload.slug,
            title: payload.title,
            synopsis: String::new(),
            cover_url: payload.cover_url,
            genres: Vec::new(),
            status: parse_anime_status(payload.status.as_deref()),
            anime_type: AnimeType::Unknown,
            score: None,
            mal_id: None,
            episodes_count: None,
            provider: prov,
            episodes: Vec::new(),
            csrf_token: None,
        };
        let episode = AnimeEpisode {
            id: payload.episode_id,
            number: payload.episode_number,
            title: None,
            thumbnail_url: None,
            aired_at: None,
        };
        db.set_anime_episode_watched(&anime, &episode, next).map_err(|e| e.to_string())?;
        let overview = query_anime_overview_in_conn(&conn, None)?;
        Ok(ToggleAnimeEpisodeWatchedResult {
            is_watched: next,
            overview,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn anime_start_playback(
    state: State<'_, AppState>,
    playback_store: State<'_, AnimePlaybackStore>,
    request: StartAnimePlaybackRequest,
) -> Result<AnimePlaybackSnapshotDto, String> {
    let owner_provider = parse_anime_provider(&request.provider)?;
    let app_snap = state.snapshot()?;
    let variant = parse_anime_variant(request.preferred_variant.as_deref().or(Some(&app_snap.anime_variant)));
    let db_path = state.db_path()?;

    let primary = Arc::new(ProviderClient::new(owner_provider).map_err(|e| e.to_string())?);
    let details = primary.get_details(&request.slug).await.map_err(|e| e.to_string())?;
    let first_page = primary.get_episodes(&details, 1).await.map_err(|e| e.to_string())?;
    let mut episodes = first_page.episodes;
    for page in 2..=first_page.total_pages {
        episodes.extend(primary.get_episodes(&details, page).await.map_err(|e| e.to_string())?.episodes);
    }
    if episodes.is_empty() && !details.episodes.is_empty() {
        episodes = details.episodes.clone();
    }
    sort_episodes(&mut episodes);
    if episodes.is_empty() {
        return Err("No episodes found for this anime".to_string());
    }

    let episode_index = match request.episode_number.as_deref() {
        Some(target) => episodes.iter().position(|ep| ep.number == target).unwrap_or(0),
        None => 0,
    };

    let history: Arc<dyn PlaybackHistory> = Arc::new(SqliteAnimeHistory {
        db_path: db_path.clone(),
        anime: details.clone(),
        watched_percent: DEFAULT_WATCHED_PERCENT,
    });

    let mut source_provider = owner_provider;
    let server = match AnimePlaybackServer::start_with_history(
        primary,
        &details,
        episodes.clone(),
        episode_index,
        variant,
        None,
        Some(history.clone()),
    )
    .await
    {
        Ok(server) => server,
        Err(original_err) => {
            let alternate = match owner_provider {
                AnimeProviders::AnimeAv1 => AnimeProviders::JkAnime,
                AnimeProviders::JkAnime => AnimeProviders::AnimeAv1,
            };
            let alt_client = Arc::new(ProviderClient::new(alternate).map_err(|e| e.to_string())?);
            let candidates = alt_client.search(&details.title, 1).await.map_err(|_| original_err.to_string())?;
            let Some(candidate) = unique_title(&details.title, &candidates.items) else {
                return Err(original_err.to_string());
            };
            let alt_details = alt_client.get_details(&candidate.slug).await.map_err(|_| original_err.to_string())?;
            if title_key(&alt_details.title) != title_key(&details.title)
                || matches!((details.mal_id, alt_details.mal_id), (Some(a), Some(b)) if a != b)
                || (details.anime_type != AnimeType::Unknown
                    && alt_details.anime_type != AnimeType::Unknown
                    && details.anime_type != alt_details.anime_type)
            {
                return Err(original_err.to_string());
            }
            let alt_server = AnimePlaybackServer::start_with_history(
                alt_client,
                &alt_details,
                episodes,
                episode_index,
                variant,
                None,
                Some(history),
            )
            .await
            .map_err(|_| original_err.to_string())?;
            source_provider = alternate;
            alt_server
        },
    };

    let state_json = server.state_json().await;
    let dto = build_snapshot_dto(&state_json, &details.slug, owner_provider, source_provider)?;

    let mut guard = playback_store.active.lock().await;
    if let Some(mut previous) = guard.take()
        && let Some(mut child) = previous.external_child.take()
    {
        let _ = child.kill();
    }
    *guard = Some(ActiveAnimePlayback {
        server,
        slug: details.slug,
        owner_provider,
        source_provider,
        external_child: None,
    });

    Ok(dto)
}

#[tauri::command]
pub async fn anime_switch_episode(
    playback_store: State<'_, AnimePlaybackStore>,
    episode_index: usize,
) -> Result<AnimePlaybackSnapshotDto, String> {
    let guard = playback_store.active.lock().await;
    let Some(active) = guard.as_ref() else {
        return Err("No active anime playback session".to_string());
    };
    let state_json = active.server.select_episode(episode_index).await.map_err(|e| e.to_string())?;
    build_snapshot_dto(&state_json, &active.slug, active.owner_provider, active.source_provider)
}

#[tauri::command]
pub async fn anime_switch_mirror(
    playback_store: State<'_, AnimePlaybackStore>,
    generation: u64,
    mirror_index: usize,
) -> Result<AnimePlaybackSnapshotDto, String> {
    let guard = playback_store.active.lock().await;
    let Some(active) = guard.as_ref() else {
        return Err("No active anime playback session".to_string());
    };
    let state_json = active.server.select_mirror(generation, mirror_index).await.map_err(|e| e.to_string())?;
    build_snapshot_dto(&state_json, &active.slug, active.owner_provider, active.source_provider)
}

#[tauri::command]
pub async fn anime_save_progress(
    playback_store: State<'_, AnimePlaybackStore>,
    payload: SaveAnimeProgressPayload,
) -> Result<(), String> {
    let guard = playback_store.active.lock().await;
    let Some(active) = guard.as_ref() else {
        return Ok(());
    };
    active
        .server
        .record_progress(payload.generation, &payload.episode_number, PlaybackProgress {
            position_seconds: payload.position_seconds,
            duration_seconds: payload.duration_seconds,
        })
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn anime_stop_playback(playback_store: State<'_, AnimePlaybackStore>) -> Result<(), String> {
    let mut guard = playback_store.active.lock().await;
    if let Some(mut previous) = guard.take()
        && let Some(mut child) = previous.external_child.take()
    {
        let _ = child.kill();
    }
    Ok(())
}

#[tauri::command]
pub async fn anime_open_external_player(playback_store: State<'_, AnimePlaybackStore>, player: String) -> Result<(), String> {
    let mut guard = playback_store.active.lock().await;
    let Some(active) = guard.as_mut() else {
        return Err("No active anime playback session".to_string());
    };
    match player.trim().to_ascii_lowercase().as_str() {
        "mpv" => {
            let child = ExternalPlayerLauncher::launch(ExternalPlayer::Mpv, None, &active.server)
                .await
                .map_err(|e| e.to_string())?;
            if let Some(mut old_child) = active.external_child.take() {
                let _ = old_child.kill();
            }
            active.external_child = Some(child);
            Ok(())
        },
        "vlc" => {
            let child = ExternalPlayerLauncher::launch(ExternalPlayer::Vlc, None, &active.server)
                .await
                .map_err(|e| e.to_string())?;
            if let Some(mut old_child) = active.external_child.take() {
                let _ = old_child.kill();
            }
            active.external_child = Some(child);
            Ok(())
        },
        "web" | "browser" => active.server.open_web().map_err(|e| e.to_string()),
        other => Err(format!("Unsupported external player: '{other}'")),
    }
}

#[tauri::command]
pub fn anime_set_preferences(state: State<'_, AppState>, payload: AnimePreferencesPayload) -> Result<InitialAppState, String> {
    state.set_anime_preferences(payload)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    use manga_core::backend::StorageMode;
    use manga_core::backend::manga_provider::{Languages, MangaProviders};
    use manga_core::config::UiLanguage;
    use pretty_assertions::assert_eq;

    use super::*;
    use crate::state::{AnimeTheme, MediaMode};

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
            let path = std::env::temp_dir().join(format!("mangora_anime_{label}_{nanos}"));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn make_state(root: &std::path::Path) -> AppState {
        AppState::from_paths(
            root.join("data"),
            root.join("config"),
            root.join("downloads"),
            root.join("data/history/manga-tui-history.db"),
            StorageMode::System,
            UiLanguage::Es,
            MangaProviders::Inmanga,
            Languages::Spanish,
        )
    }

    #[test]
    fn anime_preferences_and_sqlite_overview_roundtrip() {
        let temp = TempDirGuard::new("prefs_and_overview");
        let state = make_state(&temp.path);

        let initial = state.snapshot().unwrap();
        assert_eq!(initial.media_mode, MediaMode::Manga);
        assert_eq!(initial.anime_theme, AnimeTheme::Edgerunners);
        assert_eq!(initial.anime_provider, "animeav1");
        assert_eq!(initial.anime_variant, "sub");

        let updated = state
            .set_anime_preferences(AnimePreferencesPayload {
                media_mode: Some(MediaMode::Anime),
                anime_theme: Some(AnimeTheme::Sakura),
                anime_provider: Some("jkanime".into()),
                anime_variant: Some("dub".into()),
            })
            .unwrap();
        assert_eq!(updated.media_mode, MediaMode::Anime);
        assert_eq!(updated.anime_theme, AnimeTheme::Sakura);
        assert_eq!(updated.anime_provider, "jkanime");
        assert_eq!(updated.anime_variant, "dub");

        let conn = state.open_db_connection().unwrap();
        let db = Database::new(&conn);
        let anime = AnimeDetails {
            id: "cyberpunk-edgerunners".into(),
            slug: "cyberpunk-edgerunners".into(),
            title: "Cyberpunk: Edgerunners".into(),
            synopsis: "Night City".into(),
            cover_url: Some("https://example.test/cover.jpg".into()),
            genres: vec!["Sci-Fi".into()],
            status: AnimeStatus::Completed,
            anime_type: AnimeType::Ona,
            score: Some(8.6),
            mal_id: Some(42310),
            episodes_count: Some(10),
            provider: AnimeProviders::AnimeAv1,
            episodes: Vec::new(),
            csrf_token: None,
        };
        let ep1 = AnimeEpisode {
            id: Some("ep-1".into()),
            number: "1".into(),
            title: Some("Let You Down".into()),
            thumbnail_url: None,
            aired_at: None,
        };
        db.set_anime_favorite(&anime, true).unwrap();
        db.save_anime_progress(
            &anime,
            &ep1,
            &PlaybackProgress {
                position_seconds: 620.0,
                duration_seconds: 1440.0,
            },
            DEFAULT_WATCHED_PERCENT,
        )
        .unwrap();

        let overview = query_anime_overview_in_conn(&conn, None).unwrap();
        assert_eq!(overview.total_favorites, 1);
        assert_eq!(overview.continue_watching.len(), 1);
        assert_eq!(overview.continue_watching[0].slug, "cyberpunk-edgerunners");
        assert_eq!(overview.continue_watching[0].last_episode_number.as_deref(), Some("1"));
        assert_eq!(overview.continue_watching[0].progress_seconds, 620);
        assert_eq!(overview.continue_watching[0].duration_seconds, 1440);
        assert_eq!(overview.total_watched_episodes, 0);

        db.set_anime_episode_watched(&anime, &ep1, true).unwrap();
        let overview_after = query_anime_overview_in_conn(&conn, Some(AnimeProviders::AnimeAv1)).unwrap();
        assert_eq!(overview_after.total_watched_episodes, 1);
        assert_eq!(overview_after.continue_watching[0].watched_episodes_count, 1);
    }
}

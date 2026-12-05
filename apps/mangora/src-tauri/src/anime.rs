use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::process::Child;
use std::str::FromStr;
use std::sync::{Arc, Mutex as StdMutex, OnceLock};
use std::time::{Duration, Instant};

use anime_core::provider::animeav1::AnimeAv1Provider;
use anime_core::provider::jkanime::JkAnimeProvider;
use anime_core::{
    AnimeDetails, AnimeEpisode, AnimeEpisodesPage, AnimeError, AnimeHomeFeed, AnimePlaybackServer, AnimeProvider, AnimeProviders,
    AnimeSearchResult, AnimeStatus, AnimeSummary, AnimeType, AnimeVariant, ExternalPlayer, ExternalPlayerLauncher, PlaybackHistory,
    PlaybackProgress, VideoMirror, build_default_http_client,
};
use manga_core::backend::database::Database;
use rusqlite::{Connection, OptionalExtension, params};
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

    #[cfg(test)]
    fn with_base_url(kind: AnimeProviders, base_url: impl Into<String>) -> Result<Self, AnimeError> {
        let client = reqwest::Client::builder()
            .no_proxy()
            .user_agent(anime_core::DEFAULT_USER_AGENT)
            .build()
            .map_err(AnimeError::from)?;
        Ok(match kind {
            AnimeProviders::AnimeAv1 => Self::AnimeAv1(AnimeAv1Provider::with_base_url(client, base_url)),
            AnimeProviders::JkAnime => Self::JkAnime(JkAnimeProvider::with_base_url(client, base_url)),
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
    pub source_provider: String,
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
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub cover_url: Option<String>,
    #[serde(default)]
    pub source_provider: Option<String>,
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

const PROVIDER_COOLDOWN_DURATION: Duration = Duration::from_secs(120);

fn provider_cooldown_map() -> &'static StdMutex<HashMap<AnimeProviders, Instant>> {
    static PROVIDER_COOLDOWN: OnceLock<StdMutex<HashMap<AnimeProviders, Instant>>> = OnceLock::new();
    PROVIDER_COOLDOWN.get_or_init(|| StdMutex::new(HashMap::new()))
}

fn alternate_provider(provider: AnimeProviders) -> AnimeProviders {
    match provider {
        AnimeProviders::AnimeAv1 => AnimeProviders::JkAnime,
        AnimeProviders::JkAnime => AnimeProviders::AnimeAv1,
    }
}

fn is_connectivity_or_upstream_error(err: &AnimeError) -> bool {
    match err {
        AnimeError::Http { status: None, .. } | AnimeError::RateLimited(_) => true,
        AnimeError::Http {
            status: Some(code), ..
        } => *code == 403 || *code == 429 || *code >= 500,
        _ => false,
    }
}

fn is_provider_cooled_down(provider: AnimeProviders) -> bool {
    let Ok(mut map) = provider_cooldown_map().lock() else {
        return false;
    };
    let now = Instant::now();
    map.retain(|_, expires_at| *expires_at > now);
    map.get(&provider).is_some_and(|expires_at| *expires_at > now)
}

fn should_skip_primary(primary: AnimeProviders) -> bool {
    is_provider_cooled_down(primary) && !is_provider_cooled_down(alternate_provider(primary))
}

fn mark_provider_unhealthy(provider: AnimeProviders) {
    if let Ok(mut map) = provider_cooldown_map().lock() {
        map.insert(provider, Instant::now() + PROVIDER_COOLDOWN_DURATION);
    }
}

fn mark_provider_healthy(provider: AnimeProviders) {
    if let Ok(mut map) = provider_cooldown_map().lock() {
        map.remove(&provider);
    }
}

#[cfg(test)]
fn clear_provider_cooldowns() {
    if let Ok(mut map) = provider_cooldown_map().lock() {
        map.clear();
    }
}

fn normalize_title_key(title: &str) -> String {
    title
        .chars()
        .map(|ch| if ch.is_alphanumeric() { ch.to_ascii_lowercase() } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn slug_to_search_query(slug: &str) -> String {
    slug.replace(['-', '_'], " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

fn titles_match(left: &str, right: &str) -> bool {
    let left_key = normalize_title_key(left);
    let right_key = normalize_title_key(right);
    if left_key.is_empty() || right_key.is_empty() {
        return false;
    }
    if left_key == right_key {
        return true;
    }
    if left_key.len() >= 6 && right_key.len() >= 6 && (left_key.contains(&right_key) || right_key.contains(&left_key)) {
        return true;
    }
    let left_words: HashSet<&str> = left_key.split_whitespace().filter(|w| w.len() >= 3).collect();
    let right_words: HashSet<&str> = right_key.split_whitespace().filter(|w| w.len() >= 3).collect();
    let min_words = left_words.len().min(right_words.len());
    if min_words < 2 {
        return false;
    }
    let shared = left_words.intersection(&right_words).count();
    shared >= 2 && shared * 100 >= min_words * 60
}

fn unique_title<'a>(title: &str, candidates: &'a [AnimeSummary]) -> Option<&'a AnimeSummary> {
    let key = normalize_title_key(title);
    let mut matches = candidates.iter().filter(|candidate| normalize_title_key(&candidate.title) == key);
    let first = matches.next()?;
    matches.all(|candidate| candidate.slug == first.slug).then_some(first)
}

async fn fetch_all_details_and_episodes(
    client: &ProviderClient,
    slug: &str,
) -> Result<(AnimeDetails, Vec<AnimeEpisode>), AnimeError> {
    let details = client.get_details(slug).await?;
    let first_page = client.get_episodes(&details, 1).await?;
    let mut episodes = first_page.episodes;
    for page in 2..=first_page.total_pages {
        let next_page = client.get_episodes(&details, page).await?;
        episodes.extend(next_page.episodes);
    }
    if episodes.is_empty() && !details.episodes.is_empty() {
        episodes = details.episodes.clone();
    }
    sort_episodes(&mut episodes);
    Ok((details, episodes))
}

fn lookup_local_anime_meta(
    db_path: &PathBuf,
    provider: AnimeProviders,
    slug: &str,
) -> Option<(String, Option<String>, Option<String>)> {
    let conn = open_anime_db(db_path).ok()?;
    conn.query_row(
        "SELECT title, cover_url, status FROM animes WHERE provider = ?1 AND slug = ?2",
        params![provider.as_id(), slug],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .optional()
    .ok()
    .flatten()
}

async fn resolve_on_alternate_provider(
    alt_client: &ProviderClient,
    original_slug: &str,
    known_title: Option<&str>,
    primary_details: Option<&AnimeDetails>,
) -> Result<(AnimeDetails, Vec<AnimeEpisode>), AnimeError> {
    let clean_known = known_title.map(str::trim).filter(|s| !s.is_empty());

    if let Ok((alt_details, alt_episodes)) = fetch_all_details_and_episodes(alt_client, original_slug).await
        && !alt_episodes.is_empty()
    {
        let valid = if let Some(pd) = primary_details {
            !matches!((pd.mal_id, alt_details.mal_id), (Some(a), Some(b)) if a != b) && titles_match(&pd.title, &alt_details.title)
        } else if let Some(t) = clean_known {
            titles_match(t, &alt_details.title)
        } else {
            true
        };
        if valid {
            return Ok((alt_details, alt_episodes));
        }
    }

    let search_query = primary_details
        .map(|d| d.title.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| clean_known.map(ToString::to_string))
        .unwrap_or_else(|| slug_to_search_query(original_slug));

    if search_query.is_empty() {
        return Err(AnimeError::NotFound(format!("Cannot search alternate provider for '{original_slug}'")));
    }

    let mut candidates = alt_client.search(&search_query, 1).await?;
    if candidates.items.is_empty() {
        let words: Vec<&str> = search_query.split_whitespace().collect();
        if words.len() > 3 {
            let shorter = words[..3].join(" ");
            candidates = alt_client.search(&shorter, 1).await?;
        }
    }

    let norm_query = normalize_title_key(&search_query);
    let candidate = unique_title(&search_query, &candidates.items)
        .or_else(|| candidates.items.iter().find(|c| c.slug == original_slug))
        .or_else(|| candidates.items.iter().find(|c| normalize_title_key(&c.title) == norm_query))
        .or_else(|| candidates.items.iter().find(|c| titles_match(&search_query, &c.title)))
        .ok_or_else(|| AnimeError::NotFound(format!("No matching anime found on alternate provider for '{search_query}'")))?;

    let (alt_details, alt_episodes) = fetch_all_details_and_episodes(alt_client, &candidate.slug).await?;
    if let Some(pd) = primary_details
        && (matches!((pd.mal_id, alt_details.mal_id), (Some(a), Some(b)) if a != b)
            || (pd.anime_type != AnimeType::Unknown
                && alt_details.anime_type != AnimeType::Unknown
                && pd.anime_type != alt_details.anime_type))
    {
        return Err(AnimeError::NotFound(format!(
            "Alternate provider candidate '{}' does not match '{}'",
            alt_details.title, pd.title
        )));
    }

    Ok((alt_details, alt_episodes))
}

fn build_owner_fallback_details(
    owner_provider: AnimeProviders,
    owner_slug: &str,
    known_title: Option<&str>,
    known_cover: Option<&str>,
    known_status: Option<&str>,
    alt_details: &AnimeDetails,
) -> AnimeDetails {
    let title = known_title
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| alt_details.title.clone());
    let cover_url = known_cover
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or_else(|| alt_details.cover_url.clone());
    let status = known_status
        .map(|s| parse_anime_status(Some(s)))
        .filter(|s| *s != AnimeStatus::Unknown)
        .unwrap_or(alt_details.status);

    AnimeDetails {
        id: owner_slug.to_string(),
        slug: owner_slug.to_string(),
        title,
        synopsis: alt_details.synopsis.clone(),
        cover_url,
        genres: alt_details.genres.clone(),
        status,
        anime_type: alt_details.anime_type,
        score: alt_details.score,
        mal_id: alt_details.mal_id,
        episodes_count: alt_details.episodes_count,
        provider: owner_provider,
        episodes: Vec::new(),
        csrf_token: None,
    }
}

fn format_provider_failure(
    primary: AnimeProviders,
    primary_err: Option<&AnimeError>,
    alt_err: Option<(AnimeProviders, &AnimeError)>,
) -> String {
    let primary_name = provider_label(primary);
    match (primary_err, alt_err) {
        (Some(p_err), Some((alt, err))) => {
            let hint = if is_connectivity_or_upstream_error(p_err) {
                " (posible bloqueo de red o Cloudflare; prueba con VPN/WARP o cambia de fuente)"
            } else {
                ""
            };
            format!(
                "{primary_name} no responde ({p_err}){hint}. El respaldo {} tampoco pudo resolverlo ({err}).",
                provider_label(alt)
            )
        },
        (Some(p_err), None) => {
            let hint = if is_connectivity_or_upstream_error(p_err) {
                " (posible bloqueo de red o Cloudflare; prueba con VPN/WARP o cambia de fuente)"
            } else {
                ""
            };
            format!("{primary_name} falló: {p_err}{hint}")
        },
        (None, Some((alt, err))) => format!(
            "{primary_name} está temporalmente inaccesible (posible bloqueo de red o Cloudflare). El respaldo {} tampoco pudo resolverlo ({err}).",
            provider_label(alt)
        ),
        (None, None) => format!("{primary_name} está temporalmente inaccesible (posible bloqueo de red o Cloudflare)."),
    }
}

#[allow(clippy::too_many_arguments)]
async fn start_playback_session(
    playback_store: &AnimePlaybackStore,
    client: Arc<ProviderClient>,
    source_details: &AnimeDetails,
    episodes: Vec<AnimeEpisode>,
    requested_episode: Option<&str>,
    variant: AnimeVariant,
    db_path: PathBuf,
    owner_details: AnimeDetails,
    owner_slug: String,
    owner_provider: AnimeProviders,
) -> Result<AnimePlaybackSnapshotDto, AnimeError> {
    let source_provider = client.kind();
    let episode_index = match requested_episode {
        Some(target) => episodes.iter().position(|ep| ep.number == target).unwrap_or(0),
        None => 0,
    };
    let history: Arc<dyn PlaybackHistory> = Arc::new(SqliteAnimeHistory {
        db_path,
        anime: owner_details,
        watched_percent: DEFAULT_WATCHED_PERCENT,
    });
    let server =
        AnimePlaybackServer::start_with_history(client, source_details, episodes, episode_index, variant, None, Some(history))
            .await?;
    let state_json = server.state_json().await;
    let dto = build_snapshot_dto(&state_json, &owner_slug, owner_provider, source_provider).map_err(AnimeError::Persistence)?;
    let mut guard = playback_store.active.lock().await;
    if let Some(mut previous) = guard.take()
        && let Some(mut child) = previous.external_child.take()
    {
        let _ = child.kill();
    }
    *guard = Some(ActiveAnimePlayback {
        server,
        slug: owner_slug,
        owner_provider,
        source_provider,
        external_child: None,
    });
    Ok(dto)
}

async fn load_favorite_slugs(db_path: PathBuf, prov: AnimeProviders) -> Result<HashSet<String>, String> {
    tokio::task::spawn_blocking(move || {
        let conn = open_anime_db(&db_path)?;
        let entries = Database::new(&conn).anime_history(prov, true).map_err(|e| e.to_string())?;
        Ok::<HashSet<String>, String>(entries.into_iter().map(|e| e.slug).collect())
    })
    .await
    .map_err(|e| e.to_string())?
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
    let db_path = state.db_path()?;

    let mut primary_err: Option<AnimeError> = None;
    if !should_skip_primary(prov) {
        let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
        match client.get_home_feed().await {
            Ok(feed) => {
                mark_provider_healthy(prov);
                let fav_slugs = load_favorite_slugs(db_path, prov).await?;
                return Ok(AnimeHomeFeedDto {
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
                });
            },
            Err(err) => {
                if !is_connectivity_or_upstream_error(&err) {
                    return Err(err.to_string());
                }
                mark_provider_unhealthy(prov);
                primary_err = Some(err);
            },
        }
    }

    let alternate = alternate_provider(prov);
    let alt_client = ProviderClient::new(alternate).map_err(|e| e.to_string())?;
    match alt_client.get_home_feed().await {
        Ok(feed) => {
            mark_provider_healthy(alternate);
            let fav_slugs = load_favorite_slugs(db_path, alternate).await?;
            Ok(AnimeHomeFeedDto {
                provider: alternate.as_id().to_string(),
                provider_label: provider_label(alternate).to_string(),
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
        },
        Err(alt_err) => {
            if is_connectivity_or_upstream_error(&alt_err) {
                mark_provider_unhealthy(alternate);
            }
            Err(format_provider_failure(prov, primary_err.as_ref(), Some((alternate, &alt_err))))
        },
    }
}

#[tauri::command]
pub async fn anime_search_catalog(
    state: State<'_, AppState>,
    provider: String,
    query: String,
    page: u32,
) -> Result<AnimeSearchResultDto, String> {
    let prov = parse_anime_provider(&provider)?;
    let db_path = state.db_path()?;
    let safe_page = page.max(1);

    let mut primary_err: Option<AnimeError> = None;
    if !should_skip_primary(prov) {
        let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
        match client.search(&query, safe_page).await {
            Ok(res) => {
                mark_provider_healthy(prov);
                let fav_slugs = load_favorite_slugs(db_path, prov).await?;
                return Ok(AnimeSearchResultDto {
                    provider: prov.as_id().to_string(),
                    items: res.items.into_iter().map(|item| map_summary(item, &fav_slugs)).collect(),
                    current_page: res.current_page,
                    total_pages: res.total_pages,
                    total_records: res.total_records,
                });
            },
            Err(err) => {
                if !is_connectivity_or_upstream_error(&err) {
                    return Err(err.to_string());
                }
                mark_provider_unhealthy(prov);
                primary_err = Some(err);
            },
        }
    }

    let alternate = alternate_provider(prov);
    let alt_client = ProviderClient::new(alternate).map_err(|e| e.to_string())?;
    match alt_client.search(&query, safe_page).await {
        Ok(res) => {
            mark_provider_healthy(alternate);
            let fav_slugs = load_favorite_slugs(db_path, alternate).await?;
            Ok(AnimeSearchResultDto {
                provider: alternate.as_id().to_string(),
                items: res.items.into_iter().map(|item| map_summary(item, &fav_slugs)).collect(),
                current_page: res.current_page,
                total_pages: res.total_pages,
                total_records: res.total_records,
            })
        },
        Err(alt_err) => {
            if is_connectivity_or_upstream_error(&alt_err) {
                mark_provider_unhealthy(alternate);
            }
            Err(format_provider_failure(prov, primary_err.as_ref(), Some((alternate, &alt_err))))
        },
    }
}

#[tauri::command]
pub async fn anime_get_details(
    state: State<'_, AppState>,
    provider: String,
    slug: String,
    title: Option<String>,
) -> Result<AnimeDetailsDto, String> {
    let prov = parse_anime_provider(&provider)?;
    let db_path = state.db_path()?;

    let mut source_provider = prov;
    let (details, episodes) = if !should_skip_primary(prov) {
        let client = ProviderClient::new(prov).map_err(|e| e.to_string())?;
        match fetch_all_details_and_episodes(&client, &slug).await {
            Ok(res) => {
                mark_provider_healthy(prov);
                res
            },
            Err(err) => {
                if is_connectivity_or_upstream_error(&err) {
                    mark_provider_unhealthy(prov);
                }
                let alternate = alternate_provider(prov);
                let alt_client = ProviderClient::new(alternate).map_err(|e| e.to_string())?;
                let local_title = {
                    let db_for_meta = db_path.clone();
                    let slug_for_meta = slug.clone();
                    tokio::task::spawn_blocking(move || lookup_local_anime_meta(&db_for_meta, prov, &slug_for_meta).map(|m| m.0))
                        .await
                        .ok()
                        .flatten()
                };
                let known_title = title
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
                    .or(local_title);
                match resolve_on_alternate_provider(&alt_client, &slug, known_title.as_deref(), None).await {
                    Ok(res) => {
                        mark_provider_healthy(alternate);
                        source_provider = alternate;
                        res
                    },
                    Err(alt_err) => {
                        if is_connectivity_or_upstream_error(&alt_err) {
                            mark_provider_unhealthy(alternate);
                        }
                        return Err(format_provider_failure(prov, Some(&err), Some((alternate, &alt_err))));
                    },
                }
            },
        }
    } else {
        let alternate = alternate_provider(prov);
        let alt_client = ProviderClient::new(alternate).map_err(|e| e.to_string())?;
        let local_title = {
            let db_for_meta = db_path.clone();
            let slug_for_meta = slug.clone();
            tokio::task::spawn_blocking(move || lookup_local_anime_meta(&db_for_meta, prov, &slug_for_meta).map(|m| m.0))
                .await
                .ok()
                .flatten()
        };
        let known_title = title
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or(local_title);
        match resolve_on_alternate_provider(&alt_client, &slug, known_title.as_deref(), None).await {
            Ok(res) => {
                mark_provider_healthy(alternate);
                source_provider = alternate;
                res
            },
            Err(alt_err) => {
                if is_connectivity_or_upstream_error(&alt_err) {
                    mark_provider_unhealthy(alternate);
                }
                return Err(format_provider_failure(prov, None, Some((alternate, &alt_err))));
            },
        }
    };

    let slug_for_db = slug.clone();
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

    let display_provider_label = if source_provider == prov {
        provider_label(prov).to_string()
    } else {
        format!("{} (fallback)", provider_label(source_provider))
    };

    Ok(AnimeDetailsDto {
        id: details.id,
        slug,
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
        provider_label: display_provider_label,
        source_provider: source_provider.as_id().to_string(),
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
    let preferred_source = request
        .source_provider
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(parse_anime_provider)
        .transpose()?;
    let app_snap = state.snapshot()?;
    let variant = parse_anime_variant(request.preferred_variant.as_deref().or(Some(&app_snap.anime_variant)));
    let db_path = state.db_path()?;

    let local_meta = {
        let db_for_meta = db_path.clone();
        let slug_for_meta = request.slug.clone();
        tokio::task::spawn_blocking(move || lookup_local_anime_meta(&db_for_meta, owner_provider, &slug_for_meta))
            .await
            .ok()
            .flatten()
    };
    let (local_title, local_cover, local_status) = match local_meta {
        Some((t, c, s)) => (Some(t), c, s),
        None => (None, None, None),
    };
    let known_title = request
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or(local_title);
    let known_cover = request
        .cover_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or(local_cover);

    if let Some(sp) = preferred_source.filter(|sp| *sp != owner_provider) {
        let sp_client = Arc::new(ProviderClient::new(sp).map_err(|e| e.to_string())?);
        let sp_err = match resolve_on_alternate_provider(&sp_client, &request.slug, known_title.as_deref(), None).await {
            Ok((sp_details, sp_episodes)) => {
                if sp_episodes.is_empty() {
                    AnimeError::NotFound("No episodes found on selected source provider".to_string())
                } else {
                    mark_provider_healthy(sp);
                    let owner_details = build_owner_fallback_details(
                        owner_provider,
                        &request.slug,
                        known_title.as_deref(),
                        known_cover.as_deref(),
                        local_status.as_deref(),
                        &sp_details,
                    );
                    match start_playback_session(
                        &playback_store,
                        sp_client,
                        &sp_details,
                        sp_episodes,
                        request.episode_number.as_deref(),
                        variant,
                        db_path.clone(),
                        owner_details,
                        request.slug.clone(),
                        owner_provider,
                    )
                    .await
                    {
                        Ok(dto) => return Ok(dto),
                        Err(err) => err,
                    }
                }
            },
            Err(err) => {
                if is_connectivity_or_upstream_error(&err) {
                    mark_provider_unhealthy(sp);
                }
                err
            },
        };

        if !should_skip_primary(owner_provider) {
            let owner_client = Arc::new(ProviderClient::new(owner_provider).map_err(|e| e.to_string())?);
            match fetch_all_details_and_episodes(&owner_client, &request.slug).await {
                Ok((details, episodes)) if !episodes.is_empty() => {
                    mark_provider_healthy(owner_provider);
                    match start_playback_session(
                        &playback_store,
                        owner_client,
                        &details,
                        episodes,
                        request.episode_number.as_deref(),
                        variant,
                        db_path,
                        details.clone(),
                        details.slug.clone(),
                        owner_provider,
                    )
                    .await
                    {
                        Ok(dto) => return Ok(dto),
                        Err(owner_err) => {
                            return Err(format!(
                                "{} no pudo reproducir el episodio ({sp_err}). El respaldo {} tampoco pudo resolverlo ({owner_err}).",
                                provider_label(sp),
                                provider_label(owner_provider)
                            ));
                        },
                    }
                },
                Ok(_) => {},
                Err(owner_err) => {
                    if is_connectivity_or_upstream_error(&owner_err) {
                        mark_provider_unhealthy(owner_provider);
                    }
                    return Err(format!(
                        "{} no pudo reproducir el episodio ({sp_err}). El respaldo {} tampoco pudo resolverlo ({owner_err}).",
                        provider_label(sp),
                        provider_label(owner_provider)
                    ));
                },
            }
        }

        return Err(format!("{} no pudo reproducir el episodio ({sp_err}).", provider_label(sp)));
    }

    let mut primary_details: Option<AnimeDetails> = None;
    let mut primary_err: Option<AnimeError> = None;

    if !should_skip_primary(owner_provider) {
        let primary = Arc::new(ProviderClient::new(owner_provider).map_err(|e| e.to_string())?);
        match fetch_all_details_and_episodes(&primary, &request.slug).await {
            Ok((details, episodes)) => {
                mark_provider_healthy(owner_provider);
                if episodes.is_empty() {
                    primary_details = Some(details);
                    primary_err = Some(AnimeError::NotFound("No episodes found for this anime".to_string()));
                } else {
                    match start_playback_session(
                        &playback_store,
                        primary,
                        &details,
                        episodes,
                        request.episode_number.as_deref(),
                        variant,
                        db_path.clone(),
                        details.clone(),
                        details.slug.clone(),
                        owner_provider,
                    )
                    .await
                    {
                        Ok(dto) => return Ok(dto),
                        Err(err) => {
                            primary_details = Some(details);
                            primary_err = Some(err);
                        },
                    }
                }
            },
            Err(err) => {
                if is_connectivity_or_upstream_error(&err) {
                    mark_provider_unhealthy(owner_provider);
                }
                primary_err = Some(err);
            },
        }
    }

    let alternate = alternate_provider(owner_provider);
    let alt_client = Arc::new(ProviderClient::new(alternate).map_err(|e| e.to_string())?);

    let (alt_details, alt_episodes) =
        match resolve_on_alternate_provider(&alt_client, &request.slug, known_title.as_deref(), primary_details.as_ref()).await {
            Ok(res) => res,
            Err(alt_err) => {
                if is_connectivity_or_upstream_error(&alt_err) {
                    mark_provider_unhealthy(alternate);
                }
                return Err(format_provider_failure(owner_provider, primary_err.as_ref(), Some((alternate, &alt_err))));
            },
        };

    if alt_episodes.is_empty() {
        let empty_err = AnimeError::NotFound("No episodes found on alternate provider".to_string());
        return Err(format_provider_failure(owner_provider, primary_err.as_ref(), Some((alternate, &empty_err))));
    }

    mark_provider_healthy(alternate);
    let owner_details = primary_details.unwrap_or_else(|| {
        build_owner_fallback_details(
            owner_provider,
            &request.slug,
            known_title.as_deref(),
            known_cover.as_deref(),
            local_status.as_deref(),
            &alt_details,
        )
    });

    start_playback_session(
        &playback_store,
        alt_client,
        &alt_details,
        alt_episodes,
        request.episode_number.as_deref(),
        variant,
        db_path,
        owner_details,
        request.slug,
        owner_provider,
    )
    .await
    .map_err(|alt_err| format_provider_failure(owner_provider, primary_err.as_ref(), Some((alternate, &alt_err))))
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
    if let Some(raw) = payload.anime_provider.as_deref()
        && let Ok(prov) = parse_anime_provider(raw)
    {
        mark_provider_healthy(prov);
    }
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

    #[test]
    fn title_matching_and_connectivity_classification() {
        assert_eq!(normalize_title_key("Dark Summoner: To Dekiteiru!"), "dark summoner to dekiteiru");
        assert_eq!(slug_to_search_query("dark-summoner-to-dekiteiru"), "dark summoner to dekiteiru");
        assert!(titles_match("Dark Summoner to Dekiteiru", "Dark Summoner: To Dekiteiru"));
        assert!(titles_match("One Piece", "One Piece (TV)"));
        assert!(!titles_match("One Piece", "Bleach"));

        assert!(is_connectivity_or_upstream_error(&AnimeError::Http {
            status: None,
            message: "timed out".into()
        }));
        assert!(is_connectivity_or_upstream_error(&AnimeError::Http {
            status: Some(403),
            message: "forbidden".into()
        }));
        assert!(is_connectivity_or_upstream_error(&AnimeError::Http {
            status: Some(502),
            message: "bad gateway".into()
        }));
        assert!(is_connectivity_or_upstream_error(&AnimeError::RateLimited("429".into())));
        assert!(!is_connectivity_or_upstream_error(&AnimeError::NotFound("404".into())));
        assert!(!is_connectivity_or_upstream_error(&AnimeError::InvalidInput("bad".into())));

        let alt_err = AnimeError::ExtractionFailed("mirrors failed".into());
        let cooldown_msg = format_provider_failure(AnimeProviders::AnimeAv1, None, Some((AnimeProviders::JkAnime, &alt_err)));
        assert!(cooldown_msg.contains("temporalmente inaccesible"));
        assert!(!cooldown_msg.contains("cooldown active"));
    }

    #[test]
    fn provider_cooldown_skips_only_when_alternate_is_healthy() {
        clear_provider_cooldowns();
        assert!(!should_skip_primary(AnimeProviders::AnimeAv1));

        mark_provider_unhealthy(AnimeProviders::AnimeAv1);
        assert!(should_skip_primary(AnimeProviders::AnimeAv1));
        assert!(!should_skip_primary(AnimeProviders::JkAnime));

        // If both providers are down, never skip primary
        mark_provider_unhealthy(AnimeProviders::JkAnime);
        assert!(!should_skip_primary(AnimeProviders::AnimeAv1));
        assert!(!should_skip_primary(AnimeProviders::JkAnime));

        mark_provider_healthy(AnimeProviders::JkAnime);
        assert!(should_skip_primary(AnimeProviders::AnimeAv1));

        clear_provider_cooldowns();
        assert!(!should_skip_primary(AnimeProviders::AnimeAv1));
    }

    #[test]
    fn build_owner_fallback_details_preserves_owner_identity() {
        let alt = AnimeDetails {
            id: "999".into(),
            slug: "dark-summoner-jk".into(),
            title: "Dark Summoner Alt".into(),
            synopsis: "Synopsis from JKAnime".into(),
            cover_url: Some("https://jk.test/cover.jpg".into()),
            genres: vec!["Fantasy".into()],
            status: AnimeStatus::Ongoing,
            anime_type: AnimeType::Tv,
            score: Some(7.5),
            mal_id: Some(12345),
            episodes_count: Some(12),
            provider: AnimeProviders::JkAnime,
            episodes: Vec::new(),
            csrf_token: Some("tok".into()),
        };

        let owner = build_owner_fallback_details(
            AnimeProviders::AnimeAv1,
            "dark-summoner-to-dekiteiru",
            Some("Dark Summoner to Dekiteiru"),
            Some("https://av1.test/cover.jpg"),
            Some("Ongoing"),
            &alt,
        );

        assert_eq!(owner.provider, AnimeProviders::AnimeAv1);
        assert_eq!(owner.slug, "dark-summoner-to-dekiteiru");
        assert_eq!(owner.id, "dark-summoner-to-dekiteiru");
        assert_eq!(owner.title, "Dark Summoner to Dekiteiru");
        assert_eq!(owner.cover_url.as_deref(), Some("https://av1.test/cover.jpg"));
        assert_eq!(owner.status, AnimeStatus::Ongoing);
        assert_eq!(owner.csrf_token, None);
    }

    #[tokio::test]
    async fn resolve_on_alternate_provider_hits_direct_slug_first() {
        let server = httpmock::MockServer::start();

        server.mock(|when, then| {
            when.method(httpmock::Method::GET).path("/dark-summoner-to-dekiteiru/");
            then.status(200).header("set-cookie", "jk=1; Path=/").body(
                r#"
                    <html><head><meta name="csrf-token" content="tok_1"></head><body>
                      <div class="anime_info">
                        <h3>Dark Summoner to Dekiteiru</h3>
                        <p class="scroll">Sinopsis.</p>
                      </div>
                      <div class="anime_pic"><img src="https://cdn.jkdesa.com/dark.jpg"></div>
                      <div id="guardar-anime" data-anime="777"></div>
                      <div class="anime_data"><ul>
                        <li><span>Tipo:</span> Serie</li>
                        <li><span>Estado:</span> <div class="enemision">En emision</div></li>
                      </ul></div>
                    </body></html>
                    "#,
            );
        });

        server.mock(|when, then| {
            when.method(httpmock::Method::POST).path("/ajax/episodes/777/1");
            then.status(200).json_body(serde_json::json!({
                "total": 1,
                "last_page": 1,
                "current_page": 1,
                "per_page": 16,
                "data": [
                    { "id": 10, "number": "1", "title": "Episodio 1", "image": "", "timestamp": "" }
                ]
            }));
        });

        let client = ProviderClient::with_base_url(AnimeProviders::JkAnime, server.base_url()).unwrap();
        let (details, episodes) =
            resolve_on_alternate_provider(&client, "dark-summoner-to-dekiteiru", Some("Dark Summoner to Dekiteiru"), None)
                .await
                .unwrap();

        assert_eq!(details.slug, "dark-summoner-to-dekiteiru");
        assert_eq!(episodes.len(), 1);
        assert_eq!(episodes[0].number, "1");
    }

    #[tokio::test]
    async fn resolve_on_alternate_provider_falls_back_to_search_on_404() {
        let server = httpmock::MockServer::start();

        server.mock(|when, then| {
            when.method(httpmock::Method::GET).path("/dark-summoner-av1/");
            then.status(404).body("not found");
        });

        server.mock(|when, then| {
            when.method(httpmock::Method::GET).path("/buscar/Dark_Summoner_to_Dekiteiru/");
            then.status(200).body(
                r#"
                <div class="row page_directorio">
                  <div class="col-lg-2" data-g="ODg4">
                    <div class="anime__item">
                      <a href="https://jkanime.net/dark-summoner-tv/">
                        <div class="anime__item__pic" data-setbg="https://cdn.jkdesa.com/dark.jpg"></div>
                      </a>
                      <div class="anime__item__text">
                        <ul><li>En emision</li><li>Serie</li></ul>
                        <h5><a href="https://jkanime.net/dark-summoner-tv/">Dark Summoner to Dekiteiru</a></h5>
                      </div>
                    </div>
                  </div>
                </div>
                "#,
            );
        });

        server.mock(|when, then| {
            when.method(httpmock::Method::GET).path("/dark-summoner-tv/");
            then.status(200).header("set-cookie", "jk=2; Path=/").body(
                r#"
                    <html><head><meta name="csrf-token" content="tok_2"></head><body>
                      <div class="anime_info">
                        <h3>Dark Summoner to Dekiteiru</h3>
                        <p class="scroll">Sinopsis.</p>
                      </div>
                      <div class="anime_pic"><img src="https://cdn.jkdesa.com/dark.jpg"></div>
                      <div id="guardar-anime" data-anime="888"></div>
                      <div class="anime_data"><ul>
                        <li><span>Tipo:</span> Serie</li>
                        <li><span>Estado:</span> <div class="enemision">En emision</div></li>
                      </ul></div>
                    </body></html>
                    "#,
            );
        });

        server.mock(|when, then| {
            when.method(httpmock::Method::POST).path("/ajax/episodes/888/1");
            then.status(200).json_body(serde_json::json!({
                "total": 2,
                "last_page": 1,
                "current_page": 1,
                "per_page": 16,
                "data": [
                    { "id": 11, "number": "1", "title": null, "image": null, "timestamp": null },
                    { "id": 12, "number": "2", "title": null, "image": null, "timestamp": null }
                ]
            }));
        });

        let client = ProviderClient::with_base_url(AnimeProviders::JkAnime, server.base_url()).unwrap();
        let (details, episodes) =
            resolve_on_alternate_provider(&client, "dark-summoner-av1", Some("Dark Summoner to Dekiteiru"), None)
                .await
                .unwrap();

        assert_eq!(details.slug, "dark-summoner-tv");
        assert_eq!(episodes.len(), 2);
        assert_eq!(episodes[1].number, "2");
    }
}

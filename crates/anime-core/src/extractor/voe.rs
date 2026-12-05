use std::sync::OnceLock;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use regex::Regex;

use crate::extractor::{VideoExtractor, origin_with_trailing_slash};
use crate::model::{ResolvedStream, StreamKind, VideoMirror};
use crate::{AnimeError, DEFAULT_USER_AGENT};

#[derive(Debug, Default, Clone, Copy)]
pub struct VoeExtractor;

fn js_redirect_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?i)window\.location\.href\s*=\s*['"](https?://[^'"]+)['"]"#).expect("valid regex"))
}

fn meta_redirect_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?i)<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=(https?://[^"'\s>]+)["']"#)
            .expect("valid regex")
    })
}

fn json_script_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?is)<script[^>]+type=["']application/json["'][^>]*>(.*?)</script>"#).expect("valid regex"))
}

fn legacy_hls_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?i)['"]hls['"]\s*:\s*['"]([^'"]+)['"]"#).expect("valid regex"))
}

fn is_http_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.starts_with("http://") || trimmed.starts_with("https://")
}

fn decode_base64_padded(raw: &str) -> Option<Vec<u8>> {
    let mut clean: String = raw
        .chars()
        .filter(|ch| !ch.is_whitespace())
        .map(|ch| match ch {
            '-' => '+',
            '_' => '/',
            _ => ch,
        })
        .collect();
    if clean.is_empty() {
        return None;
    }
    let rem = clean.len() % 4;
    if rem != 0 {
        clean.extend(std::iter::repeat_n('=', 4 - rem));
    }
    STANDARD.decode(&clean).ok()
}

fn decode_voe_payload(encoded: &str) -> Option<serde_json::Value> {
    let mut rot13 = String::with_capacity(encoded.len());
    for ch in encoded.chars() {
        let mapped = match ch {
            'A'..='Z' => (((ch as u8 - b'A' + 13) % 26) + b'A') as char,
            'a'..='z' => (((ch as u8 - b'a' + 13) % 26) + b'a') as char,
            _ => ch,
        };
        rot13.push(mapped);
    }

    let mut cleaned = rot13;
    for token in ["@$", "^^", "~@", "%?", "*~", "!!", "#&", "#%", "#?"] {
        if cleaned.contains(token) {
            cleaned = cleaned.replace(token, "");
        }
    }

    let step1 = decode_base64_padded(&cleaned)?;
    let shifted: Vec<u8> = step1.into_iter().rev().map(|b| b.wrapping_sub(3)).collect();
    let reversed = String::from_utf8(shifted).ok()?;
    let json_bytes = decode_base64_padded(&reversed)?;
    let json_str = String::from_utf8(json_bytes).ok()?;
    serde_json::from_str(&json_str).ok()
}

fn extract_stream_from_html(html: &str) -> Option<String> {
    for cap in json_script_re().captures_iter(html) {
        let Ok(arr) = serde_json::from_str::<serde_json::Value>(cap[1].trim()) else {
            continue;
        };
        let Some(encoded) = arr.as_array().and_then(|items| items.first()).and_then(serde_json::Value::as_str) else {
            continue;
        };
        let Some(payload) = decode_voe_payload(encoded) else {
            continue;
        };
        for key in ["source", "hls", "direct_access_url"] {
            if let Some(candidate) = payload.get(key).and_then(serde_json::Value::as_str).map(str::trim)
                && is_http_url(candidate)
            {
                return Some(candidate.to_string());
            }
        }
    }

    if let Some(cap) = legacy_hls_re().captures(html) {
        let raw = cap[1].trim();
        if is_http_url(raw) {
            return Some(raw.to_string());
        }
        if let Some(bytes) = decode_base64_padded(raw)
            && let Ok(decoded) = String::from_utf8(bytes)
        {
            let trimmed = decoded.trim();
            if is_http_url(trimmed) {
                return Some(trimmed.to_string());
            }
        }
    }

    None
}

impl VideoExtractor for VoeExtractor {
    fn name(&self) -> &'static str {
        "VOE"
    }

    fn can_handle(&self, embed_url: &str, server_hint: &str) -> bool {
        let lower = embed_url.to_ascii_lowercase();
        let hint = server_hint.trim().to_ascii_lowercase();
        lower.contains("voe.sx/") || hint.contains("voe")
    }

    async fn extract(&self, client: &reqwest::Client, mirror: &VideoMirror) -> Result<ResolvedStream, AnimeError> {
        let mut current_url = mirror.embed_url.clone();
        let mut current_referer = mirror.referer.clone();
        let mut html = String::new();

        for _ in 0..3 {
            let response = client
                .get(&current_url)
                .header(reqwest::header::REFERER, &current_referer)
                .header(reqwest::header::USER_AGENT, DEFAULT_USER_AGENT)
                .send()
                .await?;

            let status = response.status();
            if !status.is_success() {
                return Err(AnimeError::Http {
                    status: Some(status.as_u16()),
                    message: format!("VOE returned HTTP {status} for {current_url}"),
                });
            }

            current_url = response.url().to_string();
            html = response.text().await?;

            let next_url = js_redirect_re()
                .captures(&html)
                .or_else(|| meta_redirect_re().captures(&html))
                .map(|cap| cap[1].trim().to_string());

            if let Some(next) = next_url
                && is_http_url(&next)
                && next != current_url
            {
                current_referer = origin_with_trailing_slash(&current_url).unwrap_or_else(|| "https://voe.sx/".to_string());
                current_url = next;
                continue;
            }
            break;
        }

        let stream_url = extract_stream_from_html(&html)
            .ok_or_else(|| AnimeError::ExtractionFailed(format!("Could not find stream URL inside VOE ({current_url})")))?;

        let kind = if stream_url.to_ascii_lowercase().contains(".m3u8") { StreamKind::Hls } else { StreamKind::Mp4 };
        let referer = origin_with_trailing_slash(&current_url).unwrap_or_else(|| "https://voe.sx/".to_string());
        let origin = referer.trim_end_matches('/').to_string();

        Ok(ResolvedStream {
            stream_url,
            headers: vec![
                ("Referer".to_string(), referer),
                ("Origin".to_string(), origin),
                ("User-Agent".to_string(), DEFAULT_USER_AGENT.to_string()),
            ],
            kind,
            server_name: "VOE".to_string(),
            quality: Some("HD".to_string()),
        })
    }
}

#[cfg(test)]
mod tests {
    use httpmock::prelude::*;
    use pretty_assertions::assert_eq;

    use super::*;
    use crate::build_default_http_client;
    use crate::model::AnimeVariant;

    fn encode_voe_payload(json_str: &str) -> String {
        let b64_inner = STANDARD.encode(json_str.as_bytes());
        let shifted_rev: Vec<u8> = b64_inner.as_bytes().iter().rev().map(|b| b.wrapping_add(3)).collect();
        let b64_outer = STANDARD.encode(shifted_rev);
        let with_noise = format!("{}@$^^~@{}", &b64_outer[..b64_outer.len() / 2], &b64_outer[b64_outer.len() / 2..]);
        with_noise
            .chars()
            .map(|ch| match ch {
                'A'..='Z' => (((ch as u8 - b'A' + 13) % 26) + b'A') as char,
                'a'..='z' => (((ch as u8 - b'a' + 13) % 26) + b'a') as char,
                _ => ch,
            })
            .collect()
    }

    #[tokio::test]
    async fn extracts_voe_hls_across_js_redirect_and_obfuscated_payload() {
        let server = MockServer::start();
        let redirect_target = format!("{}/e/abc123", server.base_url());
        let master_url = "https://cdn.example-voe.test/engine/hls2-c/master.m3u8?t=tok";
        let payload =
            encode_voe_payload(&format!(r#"{{"source":"{master_url}","direct_access_url":"https://cdn.example-voe.test/v.mp4"}}"#));

        server.mock(|when, then| {
            when.method(GET).path("/v/abc123");
            then.status(200)
                .body(format!(r#"<script>window.location.href = '{redirect_target}';</script>"#));
        });

        server.mock(|when, then| {
            when.method(GET).path("/e/abc123");
            then.status(200)
                .body(format!(r#"<script type="application/json">["{payload}"]</script>"#));
        });

        let client = build_default_http_client().unwrap();
        let mirror = VideoMirror {
            server_name: "VOE".to_string(),
            embed_url: format!("{}/v/abc123", server.base_url()),
            variant: AnimeVariant::Sub,
            referer: "https://jkanime.net/".to_string(),
            size: None,
        };

        assert!(VoeExtractor.can_handle(&mirror.embed_url, &mirror.server_name));
        let resolved = VoeExtractor.extract(&client, &mirror).await.unwrap();
        assert_eq!(resolved.kind, StreamKind::Hls);
        assert_eq!(resolved.stream_url, master_url);
        assert_eq!(resolved.server_name, "VOE");
        assert_eq!(resolved.quality.as_deref(), Some("HD"));
        let expected_ref = format!("{}/", server.base_url());
        assert!(resolved.headers.contains(&("Referer".to_string(), expected_ref)));
        assert!(resolved.headers.contains(&("Origin".to_string(), server.base_url())));
    }

    #[tokio::test]
    async fn extracts_legacy_base64_hls_fallback() {
        let server = MockServer::start();
        let legacy_url = "https://legacy-voe.test/hls/master.m3u8";
        let encoded = STANDARD.encode(legacy_url.as_bytes());

        server.mock(|when, then| {
            when.method(GET).path("/e/legacy");
            then.status(200)
                .body(format!(r#"<script>var sources = {{ 'hls': '{encoded}' }};</script>"#));
        });

        let client = build_default_http_client().unwrap();
        let mirror = VideoMirror {
            server_name: "VOE".to_string(),
            embed_url: format!("{}/e/legacy", server.base_url()),
            variant: AnimeVariant::Sub,
            referer: "https://jkanime.net/".to_string(),
            size: None,
        };

        let resolved = VoeExtractor.extract(&client, &mirror).await.unwrap();
        assert_eq!(resolved.kind, StreamKind::Hls);
        assert_eq!(resolved.stream_url, legacy_url);
    }
}

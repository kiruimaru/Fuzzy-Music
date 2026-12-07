//! Public single-item media adapters, separate from SoundCloud's web API.
//! Reuse bounded extractor transport and the download staging contract.
use crate::{
    DownloadQuality, RequestOptions, ResolvedStream, SoundCloudClient, SoundCloudError, Track,
    optional_string,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use url::Url;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaSource {
    Youtube,
    Vk,
    Bandcamp,
    Vimeo,
}

impl MediaSource {
    pub fn from_url(value: &str) -> Option<Self> {
        if value.len() > 4096 || value.chars().any(char::is_whitespace) {
            return None;
        }
        let url = Url::parse(value).ok()?;
        if url.scheme() != "https"
            || !url.username().is_empty()
            || url.password().is_some()
            || url.port().is_some()
            || url.path() == "/"
        {
            return None;
        }
        let host = url.host_str()?;
        match host {
            "youtube.com" | "www.youtube.com" | "music.youtube.com" | "m.youtube.com"
                if (url.path() == "/watch"
                    && url.query_pairs().any(|(k, v)| k == "v" && !v.is_empty()))
                    || url.path().starts_with("/shorts/")
                    || url.path().starts_with("/live/") =>
            {
                Some(Self::Youtube)
            }
            "youtu.be" => Some(Self::Youtube),
            "vk.com" | "www.vk.com" | "m.vk.com" | "vkvideo.ru" | "www.vkvideo.ru"
                if url.path().starts_with("/video")
                    || url.path().starts_with("/clip")
                    || url.path().starts_with("/wall") =>
            {
                Some(Self::Vk)
            }
            "vimeo.com" | "www.vimeo.com" | "player.vimeo.com" => Some(Self::Vimeo),
            _ if host.ends_with(".bandcamp.com") && url.path().starts_with("/track/") => {
                Some(Self::Bandcamp)
            }
            _ => None,
        }
    }
}

#[derive(Clone)]
pub struct MediaClient(SoundCloudClient);

impl MediaClient {
    pub fn new(transport: SoundCloudClient) -> Self {
        Self(transport)
    }

    pub fn search(
        &self,
        source: MediaSource,
        query: &str,
        limit: usize,
        options: &RequestOptions,
    ) -> Result<Vec<Track>, SoundCloudError> {
        let query = query.trim();
        if query.is_empty() || query.len() > 4096 || !(1..=100).contains(&limit) {
            return Err(invalid());
        }
        if query.starts_with("https://") {
            return Ok(vec![self.resolve(source, query, options)?.track]);
        }
        if source != MediaSource::Youtube || query.contains("://") {
            return Err(invalid());
        }
        let data = self
            .0
            .extract(&format!("ytsearch{limit}:{query}"), true, options)?;
        let entries = data
            .get("entries")
            .and_then(Value::as_array)
            .ok_or_else(|| SoundCloudError::InvalidResponse("Missing media entries".into()))?;
        entries
            .iter()
            .filter(|entry| !entry.is_null())
            .map(|entry| parse_track(source, entry, None))
            .collect()
    }

    pub fn resolve(
        &self,
        source: MediaSource,
        value: &str,
        options: &RequestOptions,
    ) -> Result<ResolvedStream, SoundCloudError> {
        if MediaSource::from_url(value) != Some(source) {
            return Err(invalid());
        }
        let data = self.0.extract(value, false, options)?;
        let data = if data.get("entries").is_some() {
            data.get("entries")
                .and_then(Value::as_array)
                .and_then(|entries| entries.first())
                .ok_or_else(|| SoundCloudError::InvalidResponse("Empty media item".into()))?
        } else {
            &data
        };
        let url = optional_string(data, "url")
            .filter(|v| {
                Url::parse(v).is_ok_and(|u| {
                    u.scheme() == "https" && u.username().is_empty() && u.password().is_none()
                })
            })
            .ok_or_else(|| SoundCloudError::InvalidResponse("No HTTPS audio stream".into()))?;
        Ok(ResolvedStream {
            track: parse_track(source, data, Some(value))?,
            url,
            protocol: optional_string(data, "protocol"),
            format_id: optional_string(data, "format_id"),
            audio_codec: optional_string(data, "acodec"),
        })
    }

    pub fn download_audio(
        &self,
        source: MediaSource,
        value: &str,
        directory: &Path,
        quality: DownloadQuality,
        options: &RequestOptions,
    ) -> Result<PathBuf, SoundCloudError> {
        if MediaSource::from_url(value) != Some(source) || !directory.is_dir() {
            return Err(invalid());
        }
        self.0
            .download_audio_inner(value, directory, quality, options)
    }
}

fn invalid() -> SoundCloudError {
    SoundCloudError::InvalidInput("Expected a supported public HTTPS media item".into())
}

fn parse_track(
    source: MediaSource,
    value: &Value,
    fallback: Option<&str>,
) -> Result<Track, SoundCloudError> {
    let required = |key| {
        optional_string(value, key)
            .ok_or_else(|| SoundCloudError::InvalidResponse(format!("Missing media {key}")))
    };
    let webpage_url = optional_string(value, "webpage_url")
        .or_else(|| fallback.map(str::to_owned))
        .or_else(|| optional_string(value, "url"))
        .filter(|v| MediaSource::from_url(v) == Some(source))
        .ok_or_else(|| SoundCloudError::InvalidResponse("Unexpected media source".into()))?;
    Ok(Track {
        id: required("id")?,
        title: required("title")?,
        uploader: optional_string(value, "uploader")
            .or_else(|| optional_string(value, "channel"))
            .or_else(|| optional_string(value, "artist")),
        duration_seconds: value.get("duration").and_then(Value::as_f64),
        webpage_url,
        artwork_url: optional_string(value, "thumbnail").or_else(|| {
            value
                .get("thumbnails")
                .and_then(Value::as_array)
                .and_then(|items| {
                    items
                        .iter()
                        .rev()
                        .find_map(|item| optional_string(item, "url"))
                })
        }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn allowlist_rejects_credentials_local_urls_and_lookalikes() {
        for url in [
            "http://youtube.com/watch?v=x",
            "https://youtube.com.evil.test/watch?v=x",
            "https://user@youtube.com/watch?v=x",
            "https://youtube.com:123/watch?v=x",
            "file:///tmp/audio",
            "https://127.0.0.1/track/x",
            "https://youtube.com/playlist?list=x",
            "https://vk.com/audios1",
            "https://a.bandcamp.com/album/x",
        ] {
            assert_eq!(MediaSource::from_url(url), None, "{url}");
        }
        for (url, source) in [
            ("https://youtu.be/test", MediaSource::Youtube),
            ("https://www.youtube.com/watch?v=test", MediaSource::Youtube),
            ("https://vk.com/video-1_2", MediaSource::Vk),
            (
                "https://artist.bandcamp.com/track/song",
                MediaSource::Bandcamp,
            ),
            ("https://vimeo.com/1234", MediaSource::Vimeo),
        ] {
            assert_eq!(MediaSource::from_url(url), Some(source));
        }
    }
    #[test]
    fn mismatched_sources_fail_before_extractor_starts() {
        let client = MediaClient::new(SoundCloudClient::new("missing"));
        assert!(matches!(
            client.resolve(
                MediaSource::Vk,
                "https://youtu.be/test",
                &RequestOptions::default()
            ),
            Err(SoundCloudError::InvalidInput(_))
        ));
        assert!(matches!(
            client.search(MediaSource::Vk, "song", 10, &RequestOptions::default()),
            Err(SoundCloudError::InvalidInput(_))
        ));
    }
}

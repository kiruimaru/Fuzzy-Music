use fuzzy_application::{
    Application, ErrorCode, RequestOptions, ResolveTrackRequest, SearchTracksRequest, Source,
};
use fuzzy_soundcloud::SoundCloudClient;
use std::{path::PathBuf, process::Command, time::Duration};

struct Fixture(PathBuf);
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
#[ignore = "Requires a permitted public media URL, network and FUZZY_YTDLP; downloads audio"]
fn live_public_media_search_resolve_and_download() {
    let executable = std::env::var_os("FUZZY_YTDLP").expect("Set FUZZY_YTDLP");
    let url = std::env::var("FUZZY_TEST_MEDIA_URL")
        .expect("Set a public URL you have permission to download");
    let source: Source = serde_json::from_value(serde_json::Value::String(
        std::env::var("FUZZY_TEST_MEDIA_SOURCE").unwrap_or_else(|_| "youtube".into()),
    ))
    .unwrap();
    let client = SoundCloudClient::new(executable);
    let app = Application::new(client.clone());
    let options = RequestOptions {
        timeout: Duration::from_secs(120),
        ..Default::default()
    };
    if source == Source::Youtube {
        let results = app
            .search_tracks_fast(
                SearchTracksRequest {
                    query: "Creative Commons music".into(),
                    limit: Some(1),
                    source,
                },
                &options,
            )
            .unwrap();
        assert!(!results.tracks.is_empty());
        assert_eq!(results.tracks[0].source, source);
    }
    let result = app
        .resolve_track(
            ResolveTrackRequest {
                source,
                track_url: url.clone(),
            },
            &options,
        )
        .unwrap();
    assert_eq!(result.track.source, source);
    assert!(result.track.stream_url.is_none());
    assert!(result.stream_url.starts_with("https://"));
    let directory = std::env::temp_dir().join(format!("fuzzy-live-media-{}", std::process::id()));
    std::fs::create_dir(&directory).unwrap();
    let fixture = Fixture(directory);
    let path = fuzzy_soundcloud::media::MediaClient::new(client)
        .download_audio(
            source.media().unwrap(),
            &url,
            &fixture.0,
            fuzzy_soundcloud::DownloadQuality::Best,
            &options,
        )
        .unwrap();
    assert!(path.metadata().unwrap().len() > 0);
}

#[test]
fn missing_and_corrupt_extractor_have_actionable_safe_errors() {
    let directory = std::env::temp_dir().join(format!("fuzzy-api-damaged-{}", std::process::id()));
    std::fs::create_dir(&directory).unwrap();
    let fixture = Fixture(directory);
    let path = fixture.0.join("yt-dlp.exe");
    for corrupt in [false, true] {
        if corrupt {
            std::fs::write(&path, b"not an executable").unwrap();
        }
        let app = Application::new(SoundCloudClient::new(&path));
        let error = app
            .search_tracks(
                SearchTracksRequest {
                    query: "music".into(),
                    limit: None,
                    source: Default::default(),
                },
                &RequestOptions::default(),
            )
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::SourceUnavailable);
        if cfg!(target_os = "windows") {
            assert!(error.message.contains("setup-windows-runtime.ps1"));
        } else if cfg!(target_os = "linux") {
            assert!(error.message.contains("setup-linux-runtime.sh"));
        } else {
            assert!(error.message.contains("install yt-dlp"));
        }
        assert!(!error.message.contains("fuzzy-api-damaged"));
        assert!(!error.retryable);
    }
}

#[test]
fn extractor_to_application_offline() {
    let directory = std::env::temp_dir().join(format!(
        "fuzzy-api-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&directory).unwrap();
    let fixture = Fixture(directory);
    let executable = fixture
        .0
        .join(format!("extractor{}", std::env::consts::EXE_SUFFIX));
    let output = Command::new("rustc")
        .arg(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/tests/fixtures/extractor.rs"
        ))
        .arg("-o")
        .arg(&executable)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let app = Application::new(SoundCloudClient::new(executable));
    let youtube = app
        .search_tracks_fast(
            SearchTracksRequest {
                query: "music".into(),
                limit: Some(2),
                source: Source::Youtube,
            },
            &RequestOptions::default(),
        )
        .unwrap()
        .tracks
        .remove(0);
    assert_eq!(youtube.source, Source::Youtube);
    assert!(youtube.stream_url.is_none());
    assert_eq!(
        app.resolve_track(
            ResolveTrackRequest {
                source: Source::Youtube,
                track_url: youtube.source_url.clone()
            },
            &RequestOptions::default()
        )
        .unwrap()
        .track
        .source,
        Source::Youtube
    );
    assert_eq!(
        app.resolve_track(
            ResolveTrackRequest {
                source: Source::Vk,
                track_url: youtube.source_url
            },
            &RequestOptions::default()
        )
        .unwrap_err()
        .code,
        ErrorCode::InvalidInput
    );
    let vk = app
        .search_tracks_fast(
            SearchTracksRequest {
                query: "https://vk.com/video-1_2".into(),
                limit: Some(1),
                source: Source::Vk,
            },
            &RequestOptions::default(),
        )
        .unwrap();
    assert_eq!(vk.tracks[0].source, Source::Vk);
    let cancelled = RequestOptions::default();
    cancelled.cancellation.cancel();
    assert_eq!(
        app.search_tracks_fast(
            SearchTracksRequest {
                query: "music".into(),
                limit: Some(1),
                source: Source::Youtube
            },
            &cancelled
        )
        .unwrap_err()
        .code,
        ErrorCode::Cancelled
    );
    assert_eq!(
        app.search_tracks_fast(
            SearchTracksRequest {
                query: "hang".into(),
                limit: Some(1),
                source: Source::Youtube
            },
            &RequestOptions {
                timeout: Duration::from_millis(50),
                ..Default::default()
            }
        )
        .unwrap_err()
        .code,
        ErrorCode::Timeout
    );
    let search = |query: &str| SearchTracksRequest {
        query: query.into(),
        limit: None,
        source: Default::default(),
    };
    let response = app
        .search_tracks(search("music"), &RequestOptions::default())
        .unwrap();
    let track = response.tracks.into_iter().next().unwrap();
    assert_eq!(track.author, "Unknown artist");
    assert_eq!(track.duration_ms, Some(1235));
    assert!(track.stream_url.is_none());
    let response = app
        .resolve_track(
            ResolveTrackRequest {
                source: Source::Soundcloud,
                track_url: track.source_url,
            },
            &RequestOptions::default(),
        )
        .unwrap();
    assert_eq!(response.track.id, track.id);
    assert_eq!(response.stream_url, "https://audio.example/temporary");
    let error = app
        .search_tracks(search("fail"), &RequestOptions::default())
        .unwrap_err();
    assert_eq!(error.code, ErrorCode::SourceUnavailable);
    assert!(!serde_json::to_string(&error).unwrap().contains("SECRET"));
    let options = RequestOptions {
        timeout: Duration::from_millis(100),
        ..Default::default()
    };
    assert_eq!(
        app.search_tracks(search("hang"), &options)
            .unwrap_err()
            .code,
        ErrorCode::Timeout
    );
    let options = RequestOptions::default();
    let cancellation = options.cancellation.clone();
    let worker = std::thread::spawn(move || app.search_tracks(search("hang"), &options));
    std::thread::sleep(Duration::from_millis(100));
    cancellation.cancel();
    assert_eq!(
        worker.join().unwrap().unwrap_err().code,
        ErrorCode::Cancelled
    );
}

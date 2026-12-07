# Task: Volume, dark themes, public media sources and release

## Goal

Fix vertical volume interaction, add five dark themes, support YouTube and
public VK/additional media links, validate and publish a new immutable release.

## Scope

- Preserve SoundCloud search, playlists, radio and library behavior.
- YouTube search and public single-item links; VK, Bandcamp and Vimeo public
  single-item links. No account scraping, cookies, DRM or access-control bypass.
- Reuse bounded extractor process control and the existing download worker.
- Keep unrelated refactoring out; preserve SQLite data and old releases.

## Progress

- Read repository context, contracts, related tasks and recent journal.
- Clean starting tree at 514b53c, equal to origin/main.
- Fixed vertical range geometry; added OLED/Forest/Rose/Ocean/Graphite themes.
- Added typed YouTube search and public VK/Bandcamp/Vimeo item adapters,
  source-aware library/download dispatch, allowlist checks and CDN CSP entries.
- Non-SoundCloud playback uses fresh resolution without speculative lookahead.
- Schema 5 changes only the reader-version guard; tables/files are preserved.
- Updated digest-verified yt-dlp and notices to 2026.12.06; Linux supports an
  explicit refresh, and Settings reports installed YouTube JS runtime presence.
- Added main push CI and Chromium/WebKit regressions; published 0.3.0 notes.
- Pushed implementation and follow-up fixes to main; tagged `06eeb88` as
  `v0.3.0` and published Linux/Windows downloads without changing old releases.

## Verification

- Rust workspace: 74 passed, seven ignored (including new opt-in live tests).
- Frontend: 49 passed; TypeScript/Vite and native debug build passed.
- Chromium: 12 passed; WebKit: 12 passed, including vertical mouse dragging,
  ArrowUp, five theme palettes, source icons and 320px overflow checks.
- Arch's default WebKit download lacked ICU/XML/JXL ABIs. Used an isolated
  Ubuntu 26.04 Playwright download and extracted old libjxl under its temporary
  runtime only; no host packages or repository files changed for this workaround.
- Live Rust YouTube search/resolve/download and mpv progress/Stop passed using
  a CC-BY 4.0 sample. Bandcamp test-song resolve/download passed.
- Live SoundCloud search/Play/Stop/replay passed with the updated extractor.
- Live public VK video metadata and audio URL extraction passed without login;
  no VK media download or listening was claimed by this metadata-only probe.
- Live pinned runtime download, notice hashes and executable version passed.
- Strict Clippy/rustfmt, context smoke, Bash syntax, Linux wrapper/APT tests,
  eight release Node tests, version alignment and actionlint passed.
- Linux tag workflow `47910956295` and Windows tag workflow `47910956245`
  completed successfully at `06eeb88`. Corrective Linux main run `47909450939`
  passed after the initial browser-test failure described below.
- Independently downloaded all twelve release assets. Six SHA-256 pairs,
  source commit/tree and Windows/Linux executable provenance matched the tag.
- The published AppImage rendered its native interface in a mapped window
  after startup, with extract-and-run and the documented WebKit workaround.
  Smoke tests used isolated app data and their processes were stopped.
- The Vimeo live probe timed out. VK downloads, Windows execution and human
  listening remain separate acceptance checks. No closed-account access or
  bulk VK catalog.

## Handoff

Branch: main. Release: v0.3.0 at `06eeb88`, published as Latest.
Git SSH fetch works. A verified temporary GitHub CLI has no authenticated
account; public API queries work, and tag-triggered Actions own publication.
Main pushed at ac2e5d0. Initial Linux main CI reached browser tests but failed;
local repeated WebKit/mobile testing reproduced a real stacking issue where
the animated title intercepted the volume thumb near minimum. Added explicit
popup stacking and hit-target assertions; ten repeated desktop/mobile drags
passed. Also allow scanning downloaded WebM/MKV containers. Corrective commits
`7ea2501` and `06eeb88`, tag workflows and published asset verification passed.
Preserved a working FUZZY_YTDLP override when installing system packages;
explicit extractor-only refresh still refuses to replace a user-owned tool.
No release work remains. Keep the tag/assets unchanged; broader platform,
source-availability and listening acceptance remain as documented above.

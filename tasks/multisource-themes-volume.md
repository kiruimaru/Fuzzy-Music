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
- Added main push CI and Chromium/WebKit regressions; prepared 0.3.0 notes.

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
- Live public VK video metadata and audio URL extraction passed without login;
  no VK media download or listening was claimed by this metadata-only probe.
- Live pinned runtime download, notice hashes and executable version passed.
- Strict Clippy/rustfmt, context smoke, Bash syntax, Linux wrapper/APT tests,
  eight release Node tests, version alignment and actionlint passed.
- Live VK/Vimeo availability, Windows execution and human listening remain
  separate acceptance checks. No closed-account access or bulk VK catalog.

## Handoff

Branch: feat/multisource-themes-volume.
Git SSH fetch works. A verified temporary GitHub CLI has no authenticated
account; public API queries work, and tag-triggered Actions own publication.
Main pushed at ac2e5d0. Initial Linux main CI reached browser tests but failed;
local repeated WebKit/mobile testing reproduced a real stacking issue where
the animated title intercepted the volume thumb near minimum. Added explicit
popup stacking and hit-target assertions; ten repeated desktop/mobile drags
passed. Also allow scanning downloaded WebM/MKV containers. Corrective push,
tag and published asset verification remain before close-out.
Preserved a working FUZZY_YTDLP override when installing system packages;
explicit extractor-only refresh still refuses to replace a user-owned tool.

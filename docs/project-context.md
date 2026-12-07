# Fuzzy Music Project Context

**Last reviewed:** 2026-12-08
**Status:** 0.3.0 published for Linux and Windows at 06eeb88; release workflows, checksums, provenance and native Linux rendering verified; old releases unchanged

## Product

Fuzzy Music is a Windows and Linux desktop player for searching and streaming
public SoundCloud and YouTube tracks and opening public VK, Bandcamp and Vimeo
item links without manually supplied API keys.

## MVP

The first release must support:

- search by track title and author;
- title, author, cover art, and duration metadata;
- play, pause, seek, and volume;
- a playback queue and track switching;
- local favourites;
- persisted settings.

Saved/custom playlists and history are post-MVP. Settings include dark, light
and five additional dark themes.
Public source playlist discovery and playback are already implemented.

## Architecture

The application is a local modular desktop app:

```text
React + TypeScript UI
          |
      Tauri 2 commands
          |
Rust application core
  |        |          |
source   playback   persistence
adapter  engine     and settings
```

There is no application server planned for the first release. The current
technical choices are Rust, Tauri 2, React, TypeScript, CSS, yt-dlp, mpv,
SQLite, Git, and GitHub.

The frontend/Rust contract is documented in
[`architecture/contracts.md`](architecture/contracts.md). Keep source-specific
response formats inside the source adapter.

## Known state

- [Release 0.3.0](https://github.com/kiruimaru/Fuzzy-Music/releases/tag/v0.3.0)
  is published as Latest at `06eeb88`. Linux run `47910956295` and Windows run
  `47910956245` passed. All twelve assets were independently downloaded; six
  SHA-256 pairs and source/executable provenance matched the tag. The downloaded
  AppImage rendered a native window on this Arch desktop with extract-and-run
  and the WebKit workaround; the isolated smoke instance was stopped.
  This release adds reliable vertical volume, five persisted dark themes,
  YouTube search/stream/download, and allowlisted public VK/Bandcamp/Vimeo
  links. Existing SQLite source keys isolate equal IDs; schema 5 only bumps
  the version marker to protect against incompatible older readers.
  SoundCloud playlists/artists/radio remain unchanged. Runtime downloads are
  pinned to verified yt-dlp 2026.12.06; YouTube also needs user-installed
  Deno/Node. Live YouTube and Bandcamp downloads, YouTube mpv progress/Stop and
  SoundCloud search/play/Stop/replay passed. Public VK metadata/stream extraction
  passed, not a download/listening check; the Vimeo probe timed out. Windows
  execution and human listening remain unverified. See decision 0021 and
  `../tasks/multisource-themes-volume.md`. Old release assets are unchanged.

- [Release 0.2.1](https://github.com/kiruimaru/Fuzzy-Music/releases/tag/v0.2.1)
  was the previous Latest at `5326c25`. Windows run `45197019327` and Linux run
  `45197019220` passed all jobs. All twelve assets were independently downloaded;
  six SHA256 sidecars, matching application commit/tree and Linux/Windows
  executable provenance passed. The downloaded AppImage opened a mapped native
  window on this Arch desktop with extract-and-run and the WebKit workaround.
  The isolated smoke instance was stopped. In-app pinned yt-dlp download is
  live-tested; privileged clean-machine installation and human listening are
  not established. See `../tasks/release-0.2.0.md`.
- [Release 0.1.0](https://github.com/kiruimaru/Fuzzy-Music/releases/tag/v0.1.0)
  was the previous Latest, tagged at `5baa7c2` after PR #29. Workflow
  `44706880926` passed Windows tests, optimized build, corresponding-source
  packaging, checksums and publication. The portable ZIP and matching source
  ZIP plus SHA256 sidecars were downloaded and verified after publication.
  See `../tasks/release-0.1.0.md` and `releases/v0.1.0.md`. Runtime tools remain
  a separate verified upstream setup; FLAC needs external ffmpeg. PRs #30/#31
  added a separate Windows EXE and Linux x86_64 AppImage without moving the
  tag or replacing existing assets. Workflow `44716472401` passed all jobs.
  The release has 16 assets, including checksums, source and provenance.
  Platform payloads were independently downloaded and verified. Windows EXE needs the setup
  script, adjacent generated `tools` and WebView2; Linux needs host `mpv` and
  current `yt-dlp`. Neither binary is signed or an installer. See
  `../tasks/platform-release-assets.md` and `linux-appimage.md`.
- Linux runtime setup for a future AppImage now has a pinned yt-dlp download,
  adjacent license notices and host package-manager installation for mpv with
  optional ffmpeg. The updated wrapper prefers adjacent yt-dlp. This work is
  on `feat/linux-runtime-bootstrap` above PR #35; v0.1.0 remains unchanged.
  See `../tasks/linux-runtime-bootstrap.md` and decision 0019. The current local
  host now has the required WebKitGTK development packages, mpv and yt-dlp
  installed by the owner. The current working tree's standalone debug build
  and native window launch passed, along with 66 Rust tests (four ignored).
  That debug service is no longer running. Current AppImage startup verification
  is recorded above; live playback and privileged setup remain unverified.
- The owner authorized integration of all open PRs. #32-#35 are merged into
  main at `7eb3545`, with their stacked base branches fast-forwarded so GitHub
  records all four as merged; the open-PR query is empty.
- Release 0.2.0 adds explicit Linux runtime setup inside the app, using a
  verified user-data yt-dlp download and consent-gated pkexec for host mpv and
  optional ffmpeg. It adds automatic AppImage builds/publication for new tags.
  See decision 0020 and `../tasks/release-0.2.0.md`. Tag v0.2.0 remains immutable:
  Linux run 45193904521 built and smoke-tested the AppImage, but Windows run
  45193904646 failed strict Clippy before publication. The Windows-specific
  lint was reproduced and fixed for 0.2.1, alongside a root-owned package
  timeout and nonblocking best-effort elevated-child cancellation. The new
  0.2.1 workflows and publication passed.
- PRs #24–#27 were already merged when this session started. The remaining
  PR #28 was validated and merged as `224ecbd`; no open PRs remained at the
  final integration check. Main now includes the local library/settings,
  playlist bookmarks with cancellable downloads, artist catalogs/list playback,
  and player motion. See their task contexts for feature-specific limits.
- Linux integration checks passed: 60 Rust tests (four ignored), 37 frontend
  tests, eight Chromium fixture scenarios, strict Clippy/rustfmt, frontend
  and native debug builds, context smoke and Bash syntax. Browser fixtures now
  answer `playlist_entries` and check title overflow/reduced motion.
  The published AppImage now has a mapped desktop window through the active
  `fuzzy-music-appimage-test.service`; the earlier debug service is inactive.
  Real GUI downloads, listening, restart persistence
  and Windows acceptance are not established by these checks.
- Windows alpha packaging/discovery from PR #20 is integrated; see
  `../tasks/windows-alpha.md`, decision 0005-portable-alpha and `windows-alpha.md`. Live portable
  search/Playing/Stop passed with Windows-only PATH and different cwd. Public
  Portable ZIP supplies npm notices; a separate matching corresponding-source
  artifact supplies application/locked Rust sources with Git/executable provenance. External
  mpv/yt-dlp are acquired directly via digest-verified first-run bootstrap because
  exact transitive mpv source was not available as an upstream bundle. Clean
  Windows runtime verification remains external. Linux alpha is assigned in #19.
- PR #23 adds public SoundCloud playlist discovery, a playlist playback queue,
  previous/next, automatic transitions, link lookahead and HLS startup caching,
  along with mpv JSON IPC pause/resume, seek and volume. Saved playlists,
  #22 now adds an independent
  editable session queue with fresh per-entry resolution, EOF/boundary behavior,
  stop-on-current-removal and a typed volume settings port. The port currently
  now uses the local SQLite settings port. Public playlist playback keeps its existing prepared sequence.
  See `../tasks/playback-queue-22.md` and decision 0009. Human listening,
  Windows acceptance and contributor review remain; #22 is not closed.
- User explicitly expanded scope to disk downloads and a local music folder.
  One SQLite database owns favourites/settings/index; one bounded worker
  downloads liked SoundCloud tracks using the configured quality preference.
  Files are kept when unliked, scanned at startup, and playable offline.
  Settings and implementation overlap #21 and need Maroi9p coordination.
  See `../tasks/favourites-local-library.md` and decision 0010.
- PRs #20 (Windows alpha) and #23 (playback controls, public playlists and
  transitions) were reviewed at heads `82bafc8` and `cfa6c69`. Their normal
  Rust/frontend checks pass, but additional reproductions expose cache limits,
  worker ownership, HTTP cancellation/deadlines, Linux release tool discovery
  and missing-runtime UI guidance defects. See
  `../tasks/pr-review-2026-11-19.md` and its regression patches.
  The owner authorized integration after manual testing, accepting the remaining
  findings as follow-up work. See `../tasks/pr20-pr23-integration.md`.
- Combined Linux verification: 44 Rust tests passed / 4 ignored, 15 frontend
  tests, four browser fixture tests, strict Clippy and rustfmt passed.
  The original PR #23 manual run had no observed crash/OOM or journal error;
  total service memory started near 269 MiB, was about 537 MiB at 12.5 minutes,
  and peaked at 677 MiB. This does not establish absence of a memory leak.
- AI context assembly has offline regression coverage in
  `scripts/test-ai-context.sh`; see `tasks/ai-context-11.md` for scope and limits.
- The repository and local Rust environment were prepared.
- `crates/application` adds synchronous typed search/resolve DTOs, safe errors,
  and explicit request control without a Tauri/runtime dependency. See decision
  0002 and `tasks/application-api.md`. PR #15 is merged; the shell uses its
  policies unchanged. Joint human owner review remains pending.
- `crates/soundcloud` contains the standalone Rust search and stream probe,
  including request timeout, cancellation, and process-group cleanup.
- The source/application boundary previously passed 14 tests on Windows/Linux.
  The shell workspace passed 20 offline tests on Linux, with child fixture and
  opt-in live audio test ignored during normal discovery.
- Strict Clippy and rustfmt checks passed for the integrated workspace.
- `src-tauri` and `src` implement minimal search, fresh resolve, owned mpv Play/
  Stop, cancellation, generation guards and exit cleanup. Source code is unchanged.
- Five frontend tests, two browser fixture smoke tests (1000px/320px), and a
  complete Tauri debug build passed. Live source/resolve/mpv play/Stop/replay
  passed using an existing local proxy; the real window returned ten tracks,
  reached Playing with an active audio-device stream and stopped its mpv child.
   Those Linux checks did not include human listening or Windows verification.
- The Windows network follow-up snapshots native manual proxy settings for both
  yt-dlp and mpv. Windows search returned ten results, fresh resolve reached Playing,
  mpv connected through the configured proxy, and Stop cleaned up the child.
  The user confirmed working search; listening was confirmed on an earlier build,
  not repeated on this build. See `../tasks/windows-network-integration.md` and
  decision 0004 for checks, startup restart requirements and PAC/bypass limitations.

The Linux evidence above consists of local checks. Native rendering needed
`WEBKIT_DISABLE_DMABUF_RENDERER=1`; direct SoundCloud access timed out.
See [`shell-development.md`](shell-development.md) and
[`../tasks/tauri-shell-14.md`](../tasks/tauri-shell-14.md) for setup and limits.
Windows alpha PR/manual build and artifact workflow is configured.

## Agreed work split

The source-integration owner is responsible for SoundCloud search, normalized
metadata, stream discovery, source errors, and later local favourites.

The application-shell owner is responsible for the Tauri 2 shell, React +
TypeScript interface, mpv integration, and build preparation.

Before connecting the modules, both owners must agree on the contracts in
[`architecture/contracts.md`](architecture/contracts.md).
The prototype's Rust types are internal source-adapter contracts, not Tauri
DTOs. Mapping and safe errors now live in `crates/application`; review the new
contract policies together during contributor review. Worker dispatch, local
stale-response guards and cancellation IPC now live in `src-tauri`.

## Delivery order

PR #12 (source), PR #15 (application API, retargeted to main), and PR #13
(context checks) are merged into main. The journal conflict in #13 was resolved
by preserving both histories. Old source branches need no separate code merge:
their implementation is already integrated, including the later guide edits.
Issue #14 shell PR #17 and Windows network PR #18 are merged into main at
`faa334a`. Their task contexts retain platform/manual acceptance limitations.
PRs #20/#23 are integrated with merge conflict resolutions preserving portable
dependency errors and mpv IPC controls. Next work is resolving the accepted
review findings, contributor contract review, and release/tool packaging decisions.

1. Confirm source connectivity and keep the source adapter isolated.
2. Create the minimal Tauri application and search states.
3. Validate mpv playback without a separate window.
4. Connect search results to playback.
5. Add queue, favourites, settings, and cross-platform checks.
6. Test and prepare Windows and Linux builds.

## Risks

- SoundCloud internals or available stream formats can change.
- Individual tracks may be unavailable or region-restricted.
- Search and stream discovery may be slow.
- mpv process behavior can differ between Windows and Linux.
- yt-dlp and mpv are external runtime dependencies and need a packaging
  decision before release.

## Open decisions

- Contributor review/coordination of #21 overlapping storage implementation and
  remaining #22 and library platform acceptance.
- Linux source-build dependency discovery/setup; AppImage wrappers now dispatch
  to host `mpv`/`yt-dlp`, while unbundled release builds still require
  beside-app tools or explicit FUZZY overrides.
- SQLite schema migration review and future migration strategy beyond version 1.
- Minimum supported Windows and Linux versions.
- Broader CI/platform acceptance beyond Windows portable and Linux AppImage.

When an open decision is resolved, add a short record under
[`decisions/`](decisions/), then update this file.

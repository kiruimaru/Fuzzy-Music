# 0021: Public media sources through the bounded extractor

Date: 2026-12-08
Status: Accepted for 0.3.0

## Context

The owner expanded scope to YouTube, VK downloads and additional public sources.
Existing SoundCloud web search, playlists, artist catalogs and radio must keep
their adapter and behavior. A new network stack or library schema is unnecessary.

## Decision

- Add typed youtube/vk/bandcamp/vimeo source values. Search requests default to
  SoundCloud for backward-compatible IPC. Source-specific metadata stays in Rust.
- Keep new adapters in `crates/soundcloud/src/media.rs`, separate from the
  SoundCloud web module. Reuse its extractor process control and disk download
  transport rather than duplicate timeout, cancellation and network policies.
  The crate's historical name is retained to avoid unrelated package churn.
- YouTube supports ytsearch and public single-video links. VK, Bandcamp and
  Vimeo accept public HTTPS item links only. Reject credentials, nonstandard
  ports, local URLs and source/URL mismatches before invoking the extractor.
- VK wall posts select the first media item. Bound extractor and download
  playlist selection to one item so no unintended bulk download occurs.
- Store sources in the existing media `(source, source_id)` unique key. Keep
  signed streams out of SQLite; offline files and unlike/delete behavior remain
  owned by the existing worker. Schema 5 changes only the version marker, not
  tables or user data: older binaries cannot deserialize new themes/sources and
  must return their existing newer-library error instead of partial reads.
- Enable installed Deno and Node for YouTube EJS, without permitting remote
  executable components, cookies or generic arbitrary-URL extraction. Pin new
  runtime downloads to verified yt-dlp 2026.12.06 and adjacent notices.
- Keep all five new themes as settings enum values and CSS variable overrides;
  existing dark/light serialized values remain valid.
- Rotate a horizontal native volume range with fixed geometry, instead of
  relying on version-sensitive vertical writing-mode semantics.

## Limits

Public availability is not guaranteed. JS runtime presence is reported, but
versions and EJS compatibility remain the user's installed-runtime responsibility.
There is no VK account integration, global VK music search, external playlist
import, DRM support or credential handling. Download and source errors remain
sanitized; offline fixtures do not prove live service availability.

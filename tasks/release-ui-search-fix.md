# Task: Release UI and search fixes

## Goal

Fix player layout overlap, make custom backgrounds replace immediately, repair
combined YouTube + SoundCloud search, remove VK Music from the user-facing
source picker, and animate view changes.

## Scope

### In scope

- Player volume popup positioning.
- Background asset cache invalidation on replacement.
- Typed `search_tracks_all` Tauri command registration.
- YouTube + SoundCloud frontend and fixture coverage.
- Removal of VK Music from the UI picker and source badges.
- Content transition animation with reduced-motion support.

### Out of scope

- Existing stored/public VK link compatibility in Rust and library data.
- New source integrations or release artifact publication.

## Progress

### Completed

- The volume popup opens above the levels group. The player reserves the full
  width of the volume and queue controls, keeping them clear of Play again.
- The mouse wheel adjusts volume in five-point steps when hovering over the
  volume button or slider. Moving from the button to the slider keeps it open.
- Background copies receive unique filenames before the previous copy is
  removed, preventing WebView asset URL reuse.
- Registered the combined search command and added frontend coverage.
- Removed VK Music from the source picker and source badges.
- Added keyed content transition animation.
- Updated Chromium fixtures for the new command.
- The queue opens above the player, and switching away from an open playlist
  clears its tracks from the search view.
- Aligned version manifests and lockfiles for `v1.0.0` and added release notes.

### Remaining

- The tagged Windows and Linux workflows package and publish `v1.0.0`.
- Live source playback remains a manual acceptance check.

## Verification

```text
npm test
50 passed

npm run build
passed

npm run test:ui -- --project=chromium
12 passed

cargo test --workspace --all-targets --locked
44 passed, 5 ignored

cargo fmt --all --check
passed
```

## Handoff

- Current branch: `feat/playhead-inspired-player`
- Files changed: `src/App.tsx`, `src/style.css`, `src/api.ts`,
  `src-tauri/src/lib.rs`, `src/app.test.tsx`, `tests/ui.spec.ts`
- Next action: verify the tagged workflows and published downloads.

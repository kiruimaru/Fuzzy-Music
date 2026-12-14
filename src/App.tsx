import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { api, backgroundUrl, isLibraryTooNew, safeMessage, type ArtistTracks, type LibraryEntry, type OnlineSource, type Playlist, type PlaylistEntry, type Track } from "./api";
import { Download, FolderOpen, Heart, Library, ListMusic, ListPlus, Music2, Radio, RefreshCw, RotateCcw, Search, Settings2, SkipBack, SkipForward, Trash2, Volume2, X } from "lucide-react";
import { settingsStore, validVolume, type AppSettings, type SettingsStore } from "./settings";
import { RuntimeSetup } from "./RuntimeSetup";
import blackMascot from "./assets/black.png";
import soundcloudIcon from "./assets/soundcloud.png";
import youtubeIcon from "./assets/youtube.png";

// Keep new webview sessions newer than requests retained by the Rust process.
const generationBase = Date.now() * 1000;
// Radio keeps at least this many tracks queued ahead of playback.
const RADIO_MIN_AHEAD = 10;

// Decorative seek marks, not audio samples: mpv only reports position and duration.
const seekMarks = Array.from({ length: 134 }, (_, index) => {
  const edge = Math.min(1, (index + 4) / 13, (137 - index) / 12);
  const envelope = .44 + .52 * Math.abs(Math.sin(index * .097) * Math.cos(index * .031));
  return Math.round(72 * edge * envelope * (.55 + .45 * Math.abs(Math.sin(index * 2.17))));
});

function time(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function Artwork({ track, size }: { track: Track | null; size: "small" | "large" }) {
  if (track?.artworkUrl) {
    return <img className={`artwork artwork-${size}`} src={track.artworkUrl} alt="" loading="lazy" />;
  }
  return <div className={`artwork artwork-${size} artwork-fallback`} aria-hidden="true">♪</div>;
}

function SourceIcon({ track }: { track: Track }) {
  const source = track.source === "soundcloud" ? "SoundCloud" :
    track.source === "youtube" ? "YouTube" : null;
  const icon = source === "SoundCloud" ? soundcloudIcon : source === "YouTube" ? youtubeIcon : null;
  return icon ? <img className="source-icon" src={icon} alt="" title={`Source: ${source}`} aria-label={`Source: ${source}`} /> : null;
}

// Scrolls a title only when it is wider than its slot, like music platforms.
function MarqueeText({ text }: { text: string }) {
  const viewport = useRef<HTMLSpanElement>(null);
  const sample = useRef<HTMLSpanElement>(null);
  const [scrolling, setScrolling] = useState(false);
  const [duration, setDuration] = useState(10);

  useEffect(() => {
    const box = viewport.current;
    const probe = sample.current;
    if (!box || !probe) return;
    const measure = () => {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        setScrolling(false);
        return;
      }
      const available = box.clientWidth;
      const content = probe.getBoundingClientRect().width;
      setScrolling(content > available + 1);
      setDuration(Math.min(24, Math.max(7, (content + 40) / 55)));
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text]);

  return (
    <span className={`marquee${scrolling ? " scrolling" : ""}`} ref={viewport}>
      <span className="marquee-track" style={{ animationDuration: `${duration}s` }}>
        <span className="marquee-copy"><span className="marquee-text" ref={sample}>{text}</span></span>
        {scrolling && <span className="marquee-copy" aria-hidden="true">{text}</span>}
      </span>
    </span>
  );
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l11-6.5z" /></svg>;
}

function PauseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>;
}

function StopIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5h11v11h-11z" /></svg>;
}

type QueueEntry = { key: number; track: Track };

/// SoundCloud pages start with the artist's permalink segment, so any track
/// or playlist URL yields the owning artist page.
function soundcloudArtistUrl(sourceUrl: string): string | null {
  try {
    const url = new URL(sourceUrl);
    if (url.protocol !== "https:" || !/^(www\.)?soundcloud\.com$/.test(url.hostname)) return null;
    const [slug] = url.pathname.split("/").filter(Boolean);
    return slug ? `https://soundcloud.com/${slug}` : null;
  } catch {
    return null;
  }
}

function artistUrlOf(track: Track): string | null {
  return track.source === "soundcloud" ? soundcloudArtistUrl(track.sourceUrl) : null;
}

export function App({ settings = settingsStore }: { settings?: SettingsStore }) {
  const [view, setView] = useState<"tracks" | "playlists" | "favourites" | "library" | "settings">("tracks");
  const [viewTransition, setViewTransition] = useState(0);
  const [queueOpen, setQueueOpen] = useState(false);
  const queuePopupRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<OnlineSource | "all">("all");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [openPlaylist, setOpenPlaylist] = useState<{ playlist: Playlist; skipped: number } | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [openArtist, setOpenArtist] = useState<ArtistTracks | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);
  const [artistError, setArtistError] = useState("");
  const [artistTab, setArtistTab] = useState<"tracks" | "albums" | "playlists">("tracks");
  const [searchState, setSearchState] = useState("idle");
  const [searchError, setSearchError] = useState("");
  const [playback, setPlayback] = useState("idle");
  const [playError, setPlayError] = useState("");
  const [selected, setSelected] = useState<Track | null>(null);
  const searchGeneration = useRef(generationBase);
  const playlistGeneration = useRef(generationBase);
  const artistGeneration = useRef(generationBase);
  const playbackGeneration = useRef(generationBase);
  const resolving = useRef(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [volume, setVolume] = useState(100);
  const [seekable, setSeekable] = useState(false);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  const volumeControlRef = useRef<HTMLDivElement>(null);
  const [controlling, setControlling] = useState(false);
  const active = playback === "playing" || playback === "paused";
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const autoAdvance = useRef(false);
  const prepareGeneration = useRef(generationBase);
  const preparedKey = useRef("");
  const observedTransitions = useRef(0);
  const recoveryAttempts = useRef(0);
  const recoveryActive = useRef(false);
  const lookaheadGeneration = useRef(generationBase);
  const lookaheadKey = useRef("");
  const lookaheadTime = useRef(0);
  const lookaheadPending = useRef(false);
  const radioGeneration = useRef(generationBase);
  const radioMode = useRef(false);
  const radioPending = useRef(false);
  const radioAttempt = useRef(0);
  const [sessionQueue, setSessionQueue] = useState<QueueEntry[]>([]);
  const sessionQueueRef = useRef<QueueEntry[]>([]);
  const entryKey = useRef(0);
  const playbackOrigin = useRef<"session" | "playlist">("session");
  const [settingsReady, setSettingsReady] = useState(false);
  const settingsLoaded = useRef(false);
  const [settingsError, setSettingsError] = useState("");
  const preferredVolume = useRef(100);
  const settingsWrites = useRef(Promise.resolve());
  const opacityTimer = useRef<number | null>(null);
  const pendingVolume = useRef<{ generation: number; value: number } | null>(null);
  const volumeSending = useRef(false);
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const libraryRef = useRef<LibraryEntry[]>([]);
  const [savedPlaylists, setSavedPlaylists] = useState<PlaylistEntry[]>([]);
  const favouritePlaylists = savedPlaylists.filter(entry => entry.favourite);
  const savedPlaylist = (playlist: Playlist) =>
    savedPlaylists.find(entry => entry.playlist.sourceUrl === playlist.sourceUrl);
  const [libraryError, setLibraryError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [preferences, setPreferences] = useState<AppSettings>({ volume: 100 });

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme ?? "dark";
  }, [preferences.theme]);

  const backgroundOpacity = preferences.backgroundOpacity ?? 60;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      "--bg-image",
      preferences.backgroundImage ? `url("${backgroundUrl(preferences.backgroundImage)}")` : "none",
    );
    root.style.setProperty("--bg-opacity", `${backgroundOpacity}%`);
    root.classList.toggle("has-background", Boolean(preferences.backgroundImage));
    const extension = preferences.backgroundImage?.split(".").pop()?.toLowerCase() ?? "";
    root.classList.toggle(
      "has-animated-background",
      ["gif", "webp", "avif"].includes(extension),
    );
  }, [preferences.backgroundImage, backgroundOpacity]);

  useEffect(() => () => {
    if (opacityTimer.current !== null) window.clearTimeout(opacityTimer.current);
  }, []);

  useEffect(() => {
    if (!queueOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setQueueOpen(false); };
    const closeOutside = (event: PointerEvent) => {
      if (!queuePopupRef.current?.contains(event.target as Node)) setQueueOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, [queueOpen]);

  async function refreshLibrary() {
    try {
      const [entries, playlists] = await Promise.all([api.library(), api.playlistEntries()]);
      libraryRef.current = entries;
      setLibrary(entries);
      setSavedPlaylists(playlists);
      setLibraryError("");
    } catch (error) {
      setLibraryError(isLibraryTooNew(error) ? safeMessage(error) : "Could not load the music library.");
    }
  }

  useEffect(() => {
    void refreshLibrary();
    const timer = window.setInterval(() => { void refreshLibrary(); }, 3000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let disposed = false;
    void settings.getSettings().then(value => {
      if (!validVolume(value.volume)) throw { code: "storage_failed" };
      if (disposed) return;
      preferredVolume.current = value.volume;
      setVolume(value.volume);
      setPreferences(value);
    }).catch(error => {
      if (!disposed) {
        setSettingsError(isLibraryTooNew(error) ? safeMessage(error) : "Could not load volume settings.");
      }
    }).finally(() => {
      if (!disposed) {
        settingsLoaded.current = true;
        setSettingsReady(true);
      }
    });
    return () => { disposed = true; };
  }, [settings]);

  useEffect(() => {
    let disposed = false;
    let polling = false;
    const timer = window.setInterval(async () => {
      if (polling) return;
      polling = true;
      const generation = playbackGeneration.current;
      try {
        const status = await api.status();
        if (!disposed && generation === playbackGeneration.current &&
            status.generation === generation && !resolving.current) {
          if ((status.transitions ?? 0) > observedTransitions.current) {
            observedTransitions.current = status.transitions ?? 0;
            const nextIndex = indexRef.current + 1;
            const next = queueRef.current[nextIndex];
            if (autoAdvance.current && next) {
              indexRef.current = nextIndex;
              setQueueIndex(nextIndex);
              setSelected(next);
              preparedKey.current = "";
            }
          }
          setPlayback(status.state === "loading" ? "starting" : status.state);
          setPosition(status.positionMs ?? 0);
          setDuration(status.durationMs ?? null);
          setVolume(status.volume ?? 100);
          setSeekable(status.seekable ?? false);
          if (status.state === "error") {
            setPlayError(status.error ?? "Playback failed. Please retry.");
            // A failed transition must not end the whole session: try the next
            // track (or the current one at the queue end) once or twice.
            if (!recoveryActive.current && autoAdvance.current && recoveryAttempts.current < 2) {
              const nextIndex = indexRef.current + 1;
              const next = queueRef.current[nextIndex];
              const target = next ?? queueRef.current[indexRef.current];
              if (target) {
                recoveryAttempts.current += 1;
                recoveryActive.current = true;
                if (next) {
                  indexRef.current = nextIndex;
                  setQueueIndex(nextIndex);
                }
                preparedKey.current = "";
                void play(target, true, true);
              } else {
                autoAdvance.current = false;
              }
            }
          } else {
            recoveryActive.current = false;
            if (status.state === "playing") recoveryAttempts.current = 0;
          }
          if (playbackOrigin.current === "playlist" && (status.state === "playing" || status.state === "paused")) {
            const next = queueRef.current[indexRef.current + 1];
            const neighbours: Track[] = [];
            for (let distance = 1; distance <= 40 && neighbours.length < 40; distance++) {
              const nextTrack = queueRef.current[indexRef.current + distance];
              const previousTrack = queueRef.current[indexRef.current - distance];
              if (nextTrack?.source === "soundcloud") neighbours.push(nextTrack);
              if (previousTrack?.source === "soundcloud" && neighbours.length < 40) neighbours.push(previousTrack);
            }
            const key = JSON.stringify(neighbours.map(track => track.sourceUrl));
            if (status.state === "playing" && autoAdvance.current && neighbours.length && !lookaheadPending.current &&
                (key !== lookaheadKey.current || Date.now() - lookaheadTime.current >= 45000)) {
              lookaheadKey.current = key;
              lookaheadTime.current = Date.now();
              lookaheadPending.current = true;
              const current = ++lookaheadGeneration.current;
              void api.prefetch(current, neighbours, generation).catch(() => {}).finally(() => {
                if (current === lookaheadGeneration.current) lookaheadPending.current = false;
              });
            }
            const remaining = status.durationMs === null ? Infinity : status.durationMs - status.positionMs;
            // Resolve close to the transition so signed URLs do not sit unused
            // for an entire long track. Pause suspends speculative work.
            if (autoAdvance.current && status.state === "playing" && next?.source === "soundcloud" && remaining <= 30000 && preparedKey.current !== next.sourceUrl) {
              preparedKey.current = next.sourceUrl;
              const preparation = ++prepareGeneration.current;
              void api.prepare(preparation, next, generation).catch(() => {
                if (preparation === prepareGeneration.current && generation === playbackGeneration.current) {
                  setPlayError(safeMessage({ code: "playback_failed" }));
                  autoAdvance.current = false;
                }
              });
            }
            // Radio keeps itself going: keep a healthy buffer of related
            // tracks ahead of playback, chaining pages as the queue shrinks.
            const remainingTracks = queueRef.current.length - indexRef.current - 1;
            if (radioMode.current && status.state === "playing" && !radioPending.current &&
                remainingTracks <= RADIO_MIN_AHEAD && Date.now() - radioAttempt.current >= 20000) {
              radioAttempt.current = Date.now();
              radioPending.current = true;
              const current = ++radioGeneration.current;
              void extendRadio(current).then(added => {
                if (current !== radioGeneration.current) return;
                if (added) radioAttempt.current = 0;
              }).catch(() => {
                // Keep the current queue; a later cycle retries the radio.
              }).finally(() => {
                if (current === radioGeneration.current) radioPending.current = false;
              });
            }
          }
          if (status.state === "stopped" && autoAdvance.current) {
            const nextIndex = indexRef.current + 1;
            const next = queueRef.current[nextIndex];
            if (next) {
              indexRef.current = nextIndex;
              setQueueIndex(nextIndex);
              void play(next, true);
            } else { autoAdvance.current = false; }
          }
        }
      } catch {
        if (!disposed && generation === playbackGeneration.current && generation > generationBase) {
          setPlayback("error");
          setPlayError("Could not read playback status. Try Stop or Play again.");
        }
      } finally {
        polling = false;
      }
    }, 250);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      void api.cancelSearch(++searchGeneration.current).catch(() => {});
      void api.cancelPlaylists(++playlistGeneration.current).catch(() => {});
      void api.cancelArtists(++artistGeneration.current).catch(() => {});
      void api.cancelRelated(++radioGeneration.current).catch(() => {});
      void api.stop(++playbackGeneration.current).catch(() => {});
      void api.cancelPreparation(++prepareGeneration.current).catch(() => {});
    };
  }, []);

  function changeQuery(value: string) {
    setQuery(value);
    setSearchState("idle");
    setSearchError("");
    setOpenPlaylist(null);
    setOpenArtist(null);
    setArtistError("");
    void api.cancelSearch(++searchGeneration.current).catch(() => {});
    void api.cancelPlaylists(++playlistGeneration.current).catch(() => {});
    void api.cancelArtists(++artistGeneration.current).catch(() => {});
  }

  function switchView(next: typeof view) {
    if (next !== view) setViewTransition(current => current + 1);
    setView(next);
    setOpenPlaylist(null);
    setOpenArtist(null);
    setArtistError("");
    setSearchState("idle");
    setSearchError("");
    void api.cancelSearch(++searchGeneration.current).catch(() => {});
    void api.cancelPlaylists(++playlistGeneration.current).catch(() => {});
    void api.cancelArtists(++artistGeneration.current).catch(() => {});
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    const generation = view === "playlists"
      ? ++playlistGeneration.current
      : ++searchGeneration.current;
    setSearchError("");
    setTracks([]);
    setPlaylists([]);
    setOpenPlaylist(null);
    if (!query.trim()) {
      setSearchState("idle");
      if (view === "playlists") {
        void api.cancelPlaylists(generation).catch(() => {});
      } else {
        void api.cancelSearch(generation).catch(() => {});
      }
      return;
    }
    setSearchState("searching");
    if (view === "playlists") {
      try {
        const response = await api.searchPlaylists(generation, query);
        if (generation !== playlistGeneration.current) return;
        setPlaylists(response.playlists);
        setSearchState(response.playlists.length ? "ready" : "empty");
      } catch (error) {
        if (generation !== playlistGeneration.current) return;
        setSearchState("error");
        setSearchError(safeMessage(error));
      }
      return;
    }
    try {
      const response = source === "all"
        ? await api.searchAll(generation, query)
        : await api.search(generation, query, source);
      if (generation !== searchGeneration.current) return;
      setTracks(response.tracks);
      setSearchState(response.tracks.length ? "ready" : "empty");
    } catch (error) {
      if (generation !== searchGeneration.current) return;
      setSearchState("error");
      setSearchError(safeMessage(error));
    }
  }

  async function openPlaylistTracks(playlist: Playlist) {
    const generation = ++playlistGeneration.current;
    setPlaylistLoading(true);
    setSearchError("");
    setOpenPlaylist(null);
    try {
      const response = await api.playlistTracks(generation, playlist);
      if (generation !== playlistGeneration.current) return;
      setOpenPlaylist({ playlist: response.playlist, skipped: response.skippedTrackCount });
      setTracks(response.tracks);
      setSearchState("ready");
    } catch (error) {
      if (generation !== playlistGeneration.current) return;
      setSearchState("error");
      setSearchError(safeMessage(error));
    } finally {
      if (generation === playlistGeneration.current) setPlaylistLoading(false);
    }
  }

  async function loadArtist(url: string) {
    const generation = ++artistGeneration.current;
    // Artist pages live in the track tab; keep search results for the back button.
    setView("tracks");
    setOpenPlaylist(null);
    setArtistLoading(true);
    setArtistError("");
    setOpenArtist(null);
    setArtistTab("tracks");
    try {
      const response = await api.artistTracks(generation, url);
      if (generation !== artistGeneration.current) return;
      setOpenArtist(response);
    } catch (error) {
      if (generation !== artistGeneration.current) return;
      setArtistError(safeMessage(error));
    } finally {
      if (generation === artistGeneration.current) setArtistLoading(false);
    }
  }

  async function openArtistTracks(track: Track) {
    const url = artistUrlOf(track);
    if (url) await loadArtist(url);
  }

  /// Every visible artist name opens the same page; plain text when no page exists.
  function artistLink(name: string, url: string | null, className = "artist-link") {
    if (!name) return null;
    if (!url) return <span className={`artist-plain ${className}`}>{name}</span>;
    return <button type="button" className={className} title={`Open artist ${name}`}
      aria-label={`Open artist ${name}`} onClick={() => void loadArtist(url)}>{name}</button>;
  }

  async function play(track: Track, fromQueue = false, forceFresh = false) {
    if (!settingsLoaded.current) return;
    if (!fromQueue) {
      const entry = addToQueue(track);
      selectQueue(entry.key);
      return;
    }
    preparedKey.current = "";
    if (playbackOrigin.current === "session") {
      ++lookaheadGeneration.current;
      lookaheadPending.current = false;
      lookaheadKey.current = "";
    }
    observedTransitions.current = 0;
    const generation = ++playbackGeneration.current;
    resolving.current = true;
    setSelected(track);
    setPlayback("resolving");
    setPlayError("");
    setPosition(0);
    setDuration(null);
    setSeekDraft(null);
    setVolumeDraft(null);
    setControlling(false);
    try {
      const local = libraryRef.current.find(entry => (entry.availableOffline || track.source === "local") &&
        entry.track.source === track.source && entry.track.id === track.id);
      if (local) await api.playLibrary(generation, local.id, preferredVolume.current);
      else if (track.source === "local") throw { code: "storage_failed" };
      else await api.play(generation, track, {
        fresh: forceFresh || playbackOrigin.current === "session" || track.source !== "soundcloud", volume: preferredVolume.current,
      });
      if (generation === playbackGeneration.current) setPlayback("starting");
    } catch (error) {
      if (generation !== playbackGeneration.current) return;
      autoAdvance.current = false;
      setPlayback("error");
      setPlayError(safeMessage(error));
    } finally {
      if (generation === playbackGeneration.current) resolving.current = false;
    }
  }

  async function stop() {
    autoAdvance.current = false;
    preparedKey.current = "";
    ++lookaheadGeneration.current;
    lookaheadPending.current = false;
    lookaheadKey.current = "";
    radioMode.current = false;
    radioPending.current = false;
    void api.cancelRelated(++radioGeneration.current).catch(() => {});
    void api.cancelPreparation(++prepareGeneration.current).catch(() => {});
    const generation = ++playbackGeneration.current;
    resolving.current = false;
    setPlayback("stopping");
    setControlling(false);
    setPlayError("");
    setSeekDraft(null);
    setVolumeDraft(null);
    try {
      await api.stop(generation);
      if (generation === playbackGeneration.current) {
        setPlayback("stopped");
        setPosition(0);
        setDuration(null);
        setSeekable(false);
        setVolume(preferredVolume.current);
      }
    } catch (error) {
      if (generation !== playbackGeneration.current) return;
      setPlayback("error");
      setPlayError(safeMessage(error));
    }
  }

  function playList(list: Track[], startIndex = 0) {
    if (!list.length || !settingsReady) return;
    ++lookaheadGeneration.current;
    lookaheadPending.current = false;
    lookaheadKey.current = "";
    ++radioGeneration.current;
    radioMode.current = false;
    radioPending.current = false;
    playbackOrigin.current = "playlist";
    queueRef.current = [...list];
    indexRef.current = startIndex;
    setQueue([...list]);
    setQueueIndex(startIndex);
    autoAdvance.current = true;
    void play(list[startIndex], true);
  }

  /// Append one page of related tracks for the furthest queue entry, falling
  /// back to the currently playing track when the tail yields nothing new.
  /// Returns the number of tracks appended.
  async function extendRadio(generation: number): Promise<number> {
    const tried = new Set<string>();
    const candidates = [queueRef.current[queueRef.current.length - 1], queueRef.current[indexRef.current]];
    for (const seed of candidates) {
      if (!seed || seed.source !== "soundcloud" || tried.has(seed.id)) continue;
      tried.add(seed.id);
      const response = await api.relatedTracks(generation, seed);
      if (generation !== radioGeneration.current || !radioMode.current) return 0;
      const known = new Set(queueRef.current.map(item => `${item.source}:${item.id}`));
      const extra = response.tracks.filter(item => !known.has(`${item.source}:${item.id}`));
      if (extra.length) {
        queueRef.current = [...queueRef.current, ...extra];
        setQueue(queueRef.current);
        return extra.length;
      }
    }
    return 0;
  }

  /// Start the seed track immediately, then extend the queue with its related
  /// tracks and keep extending it as playback approaches the queue end.
  async function startRadio(track: Track) {
    if (!settingsReady || track.source !== "soundcloud") return;
    playList([track]);
    if (playbackOrigin.current !== "playlist") return;
    radioMode.current = true;
    radioPending.current = false;
    radioAttempt.current = Date.now();
    const generation = ++radioGeneration.current;
    radioPending.current = true;
    try {
      // Build a useful buffer right away instead of stopping after one page.
      for (let round = 0; round < 3; round++) {
        if (queueRef.current.length - 1 >= RADIO_MIN_AHEAD) break;
        const added = await extendRadio(generation);
        if (!added) break;
      }
      if (generation === radioGeneration.current) radioAttempt.current = 0;
    } catch {
      if (generation === radioGeneration.current) {
        setPlayError("Radio could not load similar tracks. Try again.");
      }
    } finally {
      if (generation === radioGeneration.current) radioPending.current = false;
    }
  }

  function addToQueue(track: Track) {
    const entry = { key: ++entryKey.current, track };
    sessionQueueRef.current = [...sessionQueueRef.current, entry];
    setSessionQueue(sessionQueueRef.current);
    if (playbackOrigin.current === "session") {
      queueRef.current = sessionQueueRef.current.map(item => item.track);
      setQueue(queueRef.current);
    }
    return entry;
  }

  function selectQueue(key: number) {
    if (!settingsReady) return;
    const index = sessionQueueRef.current.findIndex(entry => entry.key === key);
    if (index < 0) return;
    ++radioGeneration.current;
    radioMode.current = false;
    radioPending.current = false;
    playbackOrigin.current = "session";
    queueRef.current = sessionQueueRef.current.map(entry => entry.track);
    indexRef.current = index;
    setQueue(queueRef.current);
    setQueueIndex(index);
    autoAdvance.current = true;
    void play(queueRef.current[index], true);
  }

  function removeFromQueue(key: number) {
    const index = sessionQueueRef.current.findIndex(entry => entry.key === key);
    if (index < 0) return;
    sessionQueueRef.current = sessionQueueRef.current.filter(entry => entry.key !== key);
    setSessionQueue(sessionQueueRef.current);
    if (playbackOrigin.current !== "session") return;
    queueRef.current = sessionQueueRef.current.map(entry => entry.track);
    setQueue(queueRef.current);
    if (index === indexRef.current) {
      indexRef.current = -1;
      setQueueIndex(-1);
      setSelected(null);
      void stop();
    } else if (index < indexRef.current) {
      indexRef.current--;
      setQueueIndex(indexRef.current);
    }
  }

  function skipQueue(direction: number) {
    const index = indexRef.current + direction;
    const track = queueRef.current[index];
    if (!track) return;
    indexRef.current = index;
    setQueueIndex(index);
    autoAdvance.current = true;
    void play(track, true);
  }

  async function control(operation: (generation: number) => Promise<void>) {
    const generation = playbackGeneration.current;
    setControlling(true);
    setPlayError("");
    setSeekDraft(null);
    setVolumeDraft(null);
    try { await operation(generation); }
    catch (error) {
      if (generation === playbackGeneration.current) setPlayError(safeMessage(error));
    } finally { if (generation === playbackGeneration.current) setControlling(false); }
  }

  function changeVolume(value: number) {
    if (!validVolume(value)) return;
    setVolumeDraft(value);
    pendingVolume.current = { generation: playbackGeneration.current, value };
    if (volumeSending.current) return;
    volumeSending.current = true;
    void (async () => {
      while (pendingVolume.current) {
        const next = pendingVolume.current;
        pendingVolume.current = null;
        if (next.generation !== playbackGeneration.current) continue;
        try {
          await api.volume(next.generation, next.value);
          if (next.generation !== playbackGeneration.current) continue;
          preferredVolume.current = next.value;
          settingsWrites.current = settingsWrites.current.then(async () => {
            const updated = await settings.updateSettings({ volume: next.value });
            setPreferences(current => ({ ...current, volume: updated.volume }));
            setSettingsError("");
          }).catch(() => setSettingsError("Could not save volume settings."));
          if (!pendingVolume.current) {
            setVolume(next.value);
            setVolumeDraft(null);
          }
        } catch (error) {
          if (next.generation === playbackGeneration.current && !pendingVolume.current) {
            setVolumeDraft(null);
            setPlayError(safeMessage(error));
          }
        }
      }
      volumeSending.current = false;
    })();
  }

  const changeVolumeWithWheel = useEffectEvent((event: WheelEvent) => {
    if (!active || event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    const current = volumeDraft ?? volume;
    const next = Math.max(0, Math.min(100, Math.round(current) - 5 * Math.sign(event.deltaY)));
    if (next !== current) changeVolume(next);
  });

  useEffect(() => {
    const element = volumeControlRef.current;
    function onWheel(event: WheelEvent) { changeVolumeWithWheel(event); }
    element?.addEventListener("wheel", onWheel, { passive: false });
    return () => element?.removeEventListener("wheel", onWheel);
  }, []);

  async function updatePreferences(patch: Partial<AppSettings>) {
    try {
      const updated = await settings.updateSettings(patch);
      setPreferences(current => ({ ...current, ...patch, ...(patch.musicFolder ? { musicFolder: updated.musicFolder } : {}) }));
      setSettingsError("");
      if (patch.musicFolder) await scanMusic();
    } catch { setSettingsError("Could not save settings."); }
  }

  function changeBackgroundOpacity(value: number) {
    if (!Number.isFinite(value)) return;
    const next = Math.round(Math.min(100, Math.max(0, value)));
    setPreferences(current => ({ ...current, backgroundOpacity: next }));
    if (opacityTimer.current !== null) window.clearTimeout(opacityTimer.current);
    // Persist after the drag settles; the preview itself updates immediately.
    opacityTimer.current = window.setTimeout(() => {
      opacityTimer.current = null;
      void updatePreferences({ backgroundOpacity: next });
    }, 300);
  }

  async function chooseBackground() {
    try {
      const path = await api.chooseBackground();
      if (path) await updatePreferences({ backgroundImage: path });
    } catch { setSettingsError("Could not load the background image."); }
  }

  async function clearBackground() {
    try {
      await api.clearBackground();
      await updatePreferences({ backgroundImage: "" });
    } catch { setSettingsError("Could not remove the background image."); }
  }

  async function scanMusic() {
    setScanning(true);
    try {
      const result = await api.scanLibrary();
      await refreshLibrary();
      if (result.truncated) setLibraryError("Library scan reached the file limit.");
      else if (result.skipped) setLibraryError(`Could not read ${result.skipped} item(s).`);
    } catch { setLibraryError("Could not scan the music folder."); }
    finally { setScanning(false); }
  }

  async function toggleFavourite(track: Track) {
    const matches = (entry: LibraryEntry) =>
      entry.track.source === track.source && entry.track.id === track.id;
    const existing = libraryRef.current.find(matches);
    const liked = !existing?.favourite;
    // Unliking removes the row immediately; the refresh below reconciles with
    // the store and restores the entry if the write fails.
    libraryRef.current = liked
      ? libraryRef.current.map(entry => matches(entry) ? { ...entry, favourite: true } : entry)
      : libraryRef.current.filter(entry => !matches(entry));
    setLibrary(libraryRef.current);
    try {
      await api.favourite(track, liked);
      await refreshLibrary();
    } catch {
      setLibraryError("Could not update favourites.");
      await refreshLibrary();
    }
  }

  async function togglePlaylistFavourite(playlist: Playlist) {
    const liked = !savedPlaylist(playlist)?.favourite;
    setSavedPlaylists(previous => previous.map(entry =>
      entry.playlist.sourceUrl === playlist.sourceUrl ? { ...entry, favourite: liked } : entry));
    try {
      await api.favouritePlaylist(playlist, liked);
      await refreshLibrary();
    } catch {
      setLibraryError("Could not update favourite playlists.");
      await refreshLibrary();
    }
  }

  async function removeTrack(entry: LibraryEntry) {
    // The row disappears immediately; a failed delete is restored by the
    // refresh below together with an error message.
    libraryRef.current = libraryRef.current.filter(item => item.id !== entry.id);
    setLibrary(libraryRef.current);
    try {
      await api.removeTrack(entry.id);
      await refreshLibrary();
    } catch {
      setLibraryError("Could not delete the track.");
      await refreshLibrary();
    }
  }

  async function downloadPlaylist(playlist: Playlist) {
    try {
      await api.downloadPlaylist(playlist);
      await refreshLibrary();
    } catch (error) { setLibraryError(safeMessage(error)); }
  }

  async function cancelPlaylistDownload(playlist: Playlist) {
    try {
      await api.cancelPlaylistDownload(playlist);
      await refreshLibrary();
    } catch (error) { setLibraryError(safeMessage(error)); }
  }

  function openSavedPlaylist(playlist: Playlist) {
    setView("playlists");
    setOpenPlaylist(null);
    setSearchState("idle");
    setSearchError("");
    setTracks([]);
    setPlaylists([]);
    void openPlaylistTracks(playlist);
  }

  const statusText =
    playback === "resolving" ? "Resolving..." :
    playback === "starting" ? "Starting audio..." :
    playback === "playing" ? "Playing" :
    playback === "paused" ? "Paused" :
    playback === "stopping" ? "Stopping..." :
    playback === "stopped" ? "Stopped" :
    playback === "error" ? playError : "Idle";

  const currentSavedPlaylist = openPlaylist ? savedPlaylist(openPlaylist.playlist) : undefined;
  const openAlbum = openPlaylist?.playlist.isAlbum ?? false;
  const libraryEntries = library.filter(entry => view === "favourites" ? entry.favourite : entry.availableOffline || entry.track.source === "local");
  const libraryTracks = libraryEntries.map(entry => entry.track);

  function savedPlaylistActions(playLabel: string) {
    if (!openPlaylist) return null;
    return <div className={openAlbum ? "playlist-actions album-actions" : "playlist-actions"}>
      <button className="primary" onClick={() => playList(tracks)} disabled={!tracks.length || !settingsReady}>{playLabel}</button>
      <button className={currentSavedPlaylist?.favourite ? "ghost small liked" : "ghost small"}
        title={currentSavedPlaylist?.favourite ? `Remove playlist ${openPlaylist.playlist.title} from favourites` : `Favourite playlist ${openPlaylist.playlist.title}`}
        aria-label={currentSavedPlaylist?.favourite ? `Remove playlist ${openPlaylist.playlist.title} from favourites` : `Favourite playlist ${openPlaylist.playlist.title}`}
        onClick={() => void togglePlaylistFavourite(openPlaylist.playlist)}><Heart /></button>
      {currentSavedPlaylist?.state === "downloading"
        ? <button className="ghost small" title={`Cancel download of playlist ${openPlaylist.playlist.title}`} aria-label={`Cancel download of playlist ${openPlaylist.playlist.title}`}
            onClick={() => void cancelPlaylistDownload(openPlaylist.playlist)}><X /></button>
        : <button className="ghost small" disabled={!tracks.length}
            title={`Download playlist ${openPlaylist.playlist.title}`} aria-label={`Download playlist ${openPlaylist.playlist.title}`}
            onClick={() => void downloadPlaylist(openPlaylist.playlist)}><Download /></button>}
      {currentSavedPlaylist && currentSavedPlaylist.total > 0 &&
        <span className="playlist-by">{currentSavedPlaylist.state === "ready" ? "Available offline" : `${currentSavedPlaylist.downloaded} of ${currentSavedPlaylist.total} downloaded`}</span>}
    </div>;
  }

  function trackRows(list: Track[]) {
    return <ul>
      {list.map((track, index) => {
        const current = selected?.source === track.source && selected.id === track.id;
        const liked = library.some(entry => entry.track.source === track.source && entry.track.id === track.id && entry.favourite);
        return <li key={`${track.source}:${track.id}`} className={current ? "current" : undefined}>
          <span className="row-index">{current && active
            ? <span className={`playing-bars${playback === "playing" ? " moving" : ""}`} aria-hidden="true"><i /><i /><i /></span>
            : index + 1}</span>
          <Artwork track={track} size="small" />
          <div className="row-text">
            <strong>{track.title}</strong>
            <button className="artist-link" disabled={!artistUrlOf(track)}
              title={`Open artist ${track.author}`} aria-label={`Open artist ${track.author}`}
              onClick={() => void openArtistTracks(track)}>{track.author}</button>
          </div>
          <SourceIcon track={track} />
          <span className="row-duration">{track.durationMs === null ? "--:--" : time(track.durationMs)}</span>
          <button className="row-play" disabled={!settingsReady || track.source !== "soundcloud"}
            title={`Start radio from ${track.title}`} aria-label={`Start radio from ${track.title}`}
            onClick={() => void startRadio(track)}><Radio /></button>
          <button className={liked ? "row-play liked" : "row-play"}
            title={liked ? `Remove ${track.title} from favourites` : `Favourite ${track.title}`}
            aria-label={liked ? `Remove ${track.title} from favourites` : `Favourite ${track.title}`}
            onClick={() => void toggleFavourite(track)}><Heart /></button>
          <button className="row-play" title={`Add ${track.title} to queue`}
            onClick={() => addToQueue(track)} aria-label={`Add ${track.title} to queue`}><ListPlus /></button>
          <button className="row-play" disabled={!settingsReady} title={`Play ${track.title}`}
            onClick={() => playList(list, index)} aria-label={`Play ${track.title}`}>
            <PlayIcon />
          </button>
        </li>;
      })}
    </ul>;
  }

  function playlistCards(list: Playlist[], kind: "playlist" | "album" = "playlist") {
    return list.map(playlist => {
      const saved = savedPlaylist(playlist);
      return <div key={playlist.id} className="playlist-card-wrap">
        <div className="playlist-card">
          <button className="playlist-card-open" onClick={() => void openPlaylistTracks(playlist)} aria-label={`Open playlist ${playlist.title}`}>
            {playlist.artworkUrl
              ? <img className="playlist-cover" src={playlist.artworkUrl} alt="" loading="lazy" />
              : <div className="playlist-cover artwork-fallback" aria-hidden="true">♪</div>}
            <strong>{playlist.title}</strong>
          </button>
          {artistLink(playlist.author, soundcloudArtistUrl(playlist.sourceUrl), "artist-link playlist-author")}
          <span className="playlist-meta">
            {kind === "album" ? "Album" : "Playlist"}
            {playlist.trackCount === null ? "" : ` · ${playlist.trackCount} ${playlist.trackCount === 1 ? "track" : "tracks"}`}
          </span>
        </div>
        <button className={saved?.favourite ? "row-play liked playlist-card-like" : "row-play playlist-card-like"}
          title={saved?.favourite ? `Remove playlist ${playlist.title} from favourites` : `Favourite playlist ${playlist.title}`}
          aria-label={saved?.favourite ? `Remove playlist ${playlist.title} from favourites` : `Favourite playlist ${playlist.title}`}
          onClick={() => void togglePlaylistFavourite(playlist)}><Heart /></button>
      </div>;
    });
  }

  const content = <div key={`${view}-${viewTransition}`} className="content view-transition">
      {(view === "tracks" || view === "playlists") && <div className="tabs" role="tablist" aria-label="Search type">
        <button role="tab" aria-selected={view === "tracks"} className={view === "tracks" ? "tab active" : "tab"}
          onClick={() => switchView("tracks")}>Tracks</button>
        <button role="tab" aria-selected={view === "playlists"} className={view === "playlists" ? "tab active" : "tab"}
          onClick={() => switchView("playlists")}>Playlists</button>
      </div>}

      {(view === "tracks" || view === "playlists") && <form className="search" onSubmit={search}>
        {view === "tracks" && <select aria-label="Music source" value={source} onChange={event => {
          setSource(event.target.value as OnlineSource | "all");
          setSearchState("idle");
          setSearchError("");
          void api.cancelSearch(++searchGeneration.current).catch(() => {});
        }}>
          <option value="all">YouTube + SoundCloud</option>
          <option value="soundcloud">SoundCloud</option>
          <option value="youtube">YouTube</option>
          <option value="bandcamp">Bandcamp · URL</option>
          <option value="vimeo">Vimeo · URL</option>
        </select>}
        <label className="sr-only" htmlFor="query">{view === "tracks" ? "Track or artist" : "Playlist name"}</label>
        <Search className="search-icon" aria-hidden="true" />
        <input id="query" value={query}
          placeholder={view === "tracks" ? (["bandcamp", "vimeo"].includes(source) ? "https://" : "What do you want to listen to?") : "Search public playlists"}
          onChange={event => changeQuery(event.target.value)} />
        <button type="submit" className="primary" disabled={!query.trim()}>Search</button>
        {searchState === "searching" && <button type="button" className="ghost" onClick={() => {
          void api.cancelSearch(++searchGeneration.current).catch(() => {});
          void api.cancelPlaylists(++playlistGeneration.current).catch(() => {});
          setSearchState("cancelled");
        }}>Cancel</button>}
      </form>}

      {(view === "tracks" || view === "playlists") && <p className="results-status" role="status" aria-live="polite">
        {searchState === "idle" ? (view === "tracks" ? (tracks.length ? `${tracks.length} tracks` : "Ready") : (playlists.length ? `${playlists.length} playlists` : "Ready")) :
         searchState === "searching" ? (view === "tracks" && source === "all" ? "Searching YouTube + SoundCloud..." : "Searching...") :
         searchState === "empty" ? (view === "tracks" ? "No tracks found." : "No playlists found.") :
         searchState === "cancelled" ? "Search cancelled." :
         searchState === "error" ? searchError :
         view === "playlists" ? `${playlists.length} ${playlists.length === 1 ? "playlist" : "playlists"}` :
         `${tracks.length} ${tracks.length === 1 ? "track" : "tracks"}`}
      </p>}

      {libraryError && <p className="library-error" role="alert">{libraryError}</p>}
      <RuntimeSetup settings={view === "settings"} />
      {view === "settings" && <section className="settings-view" aria-label="Settings">
        <h2>Settings</h2>
        <label htmlFor="download-quality">Download quality</label>
        <select id="download-quality" value={preferences.downloadQuality ?? "best"}
          onChange={event => void updatePreferences({ downloadQuality: event.target.value as AppSettings["downloadQuality"] })}>
          <option value="best">Best available</option>
          <option value="high">High (prefer up to 320 kbps)</option>
          <option value="medium">Medium (prefer up to 192 kbps)</option>
          <option value="standard">Standard (prefer up to 128 kbps)</option>
          <option value="small">Data saver (prefer up to 64 kbps)</option>
          <option value="flac">FLAC (converted)</option>
        </select>
        {preferences.downloadQuality === "flac" && <p className="results-status">Requires ffmpeg. Conversion cannot restore quality lost by the source.</p>}
        <label htmlFor="theme">Theme</label>
        <select id="theme" value={preferences.theme ?? "dark"}
          onChange={event => void updatePreferences({ theme: event.target.value as AppSettings["theme"] })}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
          <option value="oled">OLED</option>
          <option value="forest">Forest</option>
          <option value="rose">Rose</option>
          <option value="ocean">Ocean</option>
          <option value="graphite">Graphite</option>
        </select>
        <h3>Player background</h3>
        <p className="results-status">Choose any image — PNG, JPEG, WebP, animated GIF, BMP, AVIF or SVG. Move the slider to set how visible it is; the change applies while you drag.</p>
        <div className="background-setting">
          <button className="ghost" onClick={() => void chooseBackground()}>Choose background image</button>
          {preferences.backgroundImage && <button className="ghost" onClick={() => void clearBackground()}>Remove background image</button>}
          {preferences.backgroundImage && <img className="background-preview" src={backgroundUrl(preferences.backgroundImage)} alt="Current background" />}
        </div>
        <label htmlFor="background-opacity">Background opacity</label>
        <div className="background-opacity">
          <input id="background-opacity" type="range" min="0" max="100" step="1"
            value={backgroundOpacity} onChange={event => changeBackgroundOpacity(Number(event.target.value))} />
          <span>{backgroundOpacity}%</span>
        </div>
        <label>Music folder</label>
        <div className="folder-setting"><span>{preferences.musicFolder ?? "Unavailable"}</span>
          <button className="row-play" title="Choose music folder" aria-label="Choose music folder" onClick={() => void (async () => {
            try { const folder = await api.chooseFolder(); if (folder) await updatePreferences({ musicFolder: folder }); }
            catch (error) { setSettingsError(isLibraryTooNew(error) ? safeMessage(error) : "Could not choose a music folder."); }
          })()}><FolderOpen /></button>
        </div>
      </section>}

      {(view === "favourites" || view === "library") && <section className="session-queue" aria-label={view === "favourites" ? "Favourite tracks" : "Music library"}>
        <div className="library-heading"><h2>{view === "favourites" ? "Favourites" : "Music library"}</h2>
          <button className="row-play" title="Refresh music folder" aria-label="Refresh music folder" disabled={scanning} onClick={() => void scanMusic()}><RefreshCw /></button>
        </div>
        {libraryEntries.length === 0 &&
          <p className="results-status">{view === "favourites" ? "No favourites yet." : "No local tracks found."}</p>}
        <ol>{libraryEntries.map((entry, index) =>
          <li key={entry.id}>
            <Artwork track={entry.track} size="small" />
            <div className="row-text"><strong>{entry.track.title}</strong><span>{artistLink(entry.track.author, artistUrlOf(entry.track), "artist-link inline")} · {
              entry.availableOffline ? "Available offline" : entry.downloadState === "downloading" ? "Downloading" :
              entry.downloadState === "pending" ? "Waiting to download" : entry.downloadState === "error" ? "Download failed" :
              entry.downloadState === "missing" ? "File missing" : "Online"
            }</span></div>
            {entry.favourite && !entry.availableOffline && (entry.downloadState === "error" || entry.downloadState === "missing" || entry.downloadState === "none") &&
              <button className="row-play" title={`Retry ${entry.track.title}`} aria-label={`Retry ${entry.track.title}`} onClick={() => void api.retryDownload(entry.id).then(refreshLibrary).catch(() => setLibraryError("Could not retry download."))}><RefreshCw /></button>}
            <button className="row-play" title={`Add ${entry.track.title} to queue`} aria-label={`Add ${entry.track.title} to queue`} onClick={() => addToQueue(entry.track)}><ListPlus /></button>
            <button className="row-play" title={`Play ${entry.track.title}`} aria-label={`Play ${entry.track.title}`} disabled={!settingsReady} onClick={() => playList(libraryTracks, index)}><PlayIcon /></button>
            {entry.track.source === "soundcloud" && <button className="row-play" title={`Start radio from ${entry.track.title}`}
              aria-label={`Start radio from ${entry.track.title}`} disabled={!settingsReady} onClick={() => void startRadio(entry.track)}><Radio /></button>}
            <button className={entry.favourite ? "row-play liked" : "row-play"} title={entry.favourite ? `Remove ${entry.track.title} from favourites` : `Add ${entry.track.title} to favourites`}
              aria-label={entry.favourite ? `Remove ${entry.track.title} from favourites` : `Add ${entry.track.title} to favourites`} onClick={() => void toggleFavourite(entry.track)}><Heart /></button>
            <button className="row-play" title={`Delete ${entry.track.title}`}
              aria-label={`Delete ${entry.track.title} from library`} onClick={() => void removeTrack(entry)}><Trash2 /></button>
          </li>)}</ol>
      </section>}

      {view === "favourites" && favouritePlaylists.length > 0 &&
        <section className="session-queue" aria-label="Favourite playlists">
          <div className="library-heading"><h2>Favourite playlists</h2></div>
          <ol className="playlist-rows">{favouritePlaylists.map(entry =>
            <li key={entry.id}>
              {entry.playlist.artworkUrl
                ? <img className="artwork artwork-small" src={entry.playlist.artworkUrl} alt="" loading="lazy" />
                : <div className="artwork artwork-small artwork-fallback" aria-hidden="true">♪</div>}
              <div className="row-text"><strong>{entry.playlist.title}</strong><span>{artistLink(entry.playlist.author, soundcloudArtistUrl(entry.playlist.sourceUrl), "artist-link inline")} · {
                entry.state === "ready" ? `Downloaded · ${entry.total} ${entry.total === 1 ? "track" : "tracks"}` :
                entry.total > 0 ? `${entry.downloaded} of ${entry.total} downloaded` :
                entry.playlist.trackCount === null ? "Playlist" : `${entry.playlist.trackCount} ${entry.playlist.trackCount === 1 ? "track" : "tracks"}`
              }</span></div>
              {entry.state === "downloading" &&
                <button className="row-play" title={`Cancel download of playlist ${entry.playlist.title}`} aria-label={`Cancel download of playlist ${entry.playlist.title}`}
                  onClick={() => void cancelPlaylistDownload(entry.playlist)}><X /></button>}
              {entry.state !== "ready" && entry.state !== "downloading" &&
                <button className="row-play" title={`Download playlist ${entry.playlist.title}`} aria-label={`Download playlist ${entry.playlist.title}`}
                  onClick={() => void downloadPlaylist(entry.playlist)}><Download /></button>}
              <button className="row-play" title={`Open playlist ${entry.playlist.title}`} aria-label={`Open playlist ${entry.playlist.title}`}
                onClick={() => openSavedPlaylist(entry.playlist)}><ListMusic /></button>
              <button className="row-play" title={`Remove playlist ${entry.playlist.title} from favourites`}
                aria-label={`Remove playlist ${entry.playlist.title} from favourites`}
                onClick={() => void togglePlaylistFavourite(entry.playlist)}><Trash2 /></button>
            </li>)}</ol>
        </section>}

      {view === "playlists" && !openPlaylist &&
        <section aria-label="Playlist results" className="playlist-grid">
          {playlistCards(playlists)}
        </section>}

      {view === "playlists" && !openPlaylist && playlistLoading && <p className="results-status">Loading playlist...</p>}

      {openPlaylist &&
        <section className={openAlbum ? "playlist-header album-header" : "playlist-header"} aria-label={openAlbum ? "Album" : undefined}>
          <button className="ghost small" onClick={() => {
            setOpenPlaylist(null);
            setTracks([]);
            setSearchState(playlists.length ? "ready" : "idle");
          }}>← {openArtist ? "Back to artist" : "Back to playlists"}</button>
          {openAlbum
            ? <div className="album-banner">
                {openPlaylist.playlist.artworkUrl && <img className="album-backdrop" src={openPlaylist.playlist.artworkUrl} alt="" aria-hidden="true" />}
                {openPlaylist.playlist.artworkUrl
                  ? <img className="album-cover" src={openPlaylist.playlist.artworkUrl} alt="" />
                  : <div className="album-cover artwork-fallback" aria-hidden="true">♪</div>}
                <div className="album-info">
                  <p className="eyebrow">Album</p>
                  <h2>{openPlaylist.playlist.title}</h2>
                  <p className="album-stats">
                    {artistLink(openPlaylist.playlist.author, soundcloudArtistUrl(openPlaylist.playlist.sourceUrl), "artist-link inline")} · {tracks.length} of{" "}
                    {openPlaylist.playlist.trackCount ?? tracks.length}{" "}
                    {(openPlaylist.playlist.trackCount ?? tracks.length) === 1 ? "track" : "tracks"}
                    {openPlaylist.playlist.durationMs !== null ? ` · ${time(openPlaylist.playlist.durationMs)}` : ""}
                  </p>
                  {openPlaylist.skipped > 0 &&
                    <p className="playlist-note">
                      {openPlaylist.skipped === 1
                        ? "1 track is unavailable and was skipped."
                        : `${openPlaylist.skipped} tracks are unavailable and were skipped.`}
                    </p>}
                  {savedPlaylistActions("Play album")}
                </div>
              </div>
            : <div className="playlist-hero">
                {openPlaylist.playlist.artworkUrl
                  ? <img className="playlist-hero-cover" src={openPlaylist.playlist.artworkUrl} alt="" />
                  : <div className="playlist-hero-cover artwork-fallback" aria-hidden="true">♪</div>}
                <div>
                  <p className="eyebrow">Playlist</p>
                  <h2>{openPlaylist.playlist.title}</h2>
                  <p className="playlist-by">
                    {artistLink(openPlaylist.playlist.author, soundcloudArtistUrl(openPlaylist.playlist.sourceUrl), "artist-link inline")} · {tracks.length} of{" "}
                    {openPlaylist.playlist.trackCount ?? tracks.length}{" "}
                    {(openPlaylist.playlist.trackCount ?? tracks.length) === 1 ? "track" : "tracks"}
                  </p>
                  {openPlaylist.skipped > 0 &&
                    <p className="playlist-note">
                      {openPlaylist.skipped === 1
                        ? "1 track is unavailable and was skipped."
                        : `${openPlaylist.skipped} tracks are unavailable and were skipped.`}
                    </p>}
                </div>
              </div>}
          {!openAlbum && savedPlaylistActions("Play playlist")}
        </section>}

      {view === "tracks" && openArtist && !openPlaylist &&
        <section className="artist-page" aria-label="Artist">
          <button className="ghost small" onClick={() => { setOpenArtist(null); setArtistTab("tracks"); }}>← Back to search</button>
          <div className="artist-banner">
            {openArtist.artist.avatarUrl && <img className="artist-backdrop" src={openArtist.artist.avatarUrl} alt="" aria-hidden="true" />}
            {openArtist.artist.avatarUrl
              ? <img className="artist-avatar" src={openArtist.artist.avatarUrl} alt="" />
              : <div className="artist-avatar artwork-fallback" aria-hidden="true">♪</div>}
            <div className="artist-info">
              <p className="eyebrow">Artist</p>
              <h2>{openArtist.artist.name}</h2>
              <p className="artist-stats">
                {openArtist.tracks.length} {openArtist.tracks.length === 1 ? "track" : "tracks"}
                {openArtist.albums.length > 0 ? ` · ${openArtist.albums.length} ${openArtist.albums.length === 1 ? "album" : "albums"}` : ""}
                {openArtist.playlists.length > 0 ? ` · ${openArtist.playlists.length} ${openArtist.playlists.length === 1 ? "playlist" : "playlists"}` : ""}
                {openArtist.artist.trackCount !== null && openArtist.artist.trackCount > openArtist.tracks.length
                  ? ` · ${openArtist.artist.trackCount} on SoundCloud` : ""}
              </p>
              <div className="artist-actions">
                <button className="primary" onClick={() => playList(openArtist.tracks)} disabled={!openArtist.tracks.length || !settingsReady}>Play artist</button>
              </div>
            </div>
          </div>
          <div className="tabs artist-tabs" role="tablist" aria-label="Artist content">
            <button role="tab" aria-selected={artistTab === "tracks"} className={artistTab === "tracks" ? "tab active" : "tab"}
              onClick={() => setArtistTab("tracks")}>Tracks<span className="tab-count" aria-hidden="true">{openArtist.tracks.length}</span></button>
            {openArtist.albums.length > 0 &&
              <button role="tab" aria-selected={artistTab === "albums"} className={artistTab === "albums" ? "tab active" : "tab"}
                onClick={() => setArtistTab("albums")}>Albums<span className="tab-count" aria-hidden="true">{openArtist.albums.length}</span></button>}
            {openArtist.playlists.length > 0 &&
              <button role="tab" aria-selected={artistTab === "playlists"} className={artistTab === "playlists" ? "tab active" : "tab"}
                onClick={() => setArtistTab("playlists")}>Playlists<span className="tab-count" aria-hidden="true">{openArtist.playlists.length}</span></button>}
          </div>
        </section>}

      {view === "tracks" && artistLoading && <p className="results-status">Loading artist...</p>}
      {view === "tracks" && artistError && <p className="results-status" role="alert">{artistError}</p>}

      {(view === "tracks" || view === "playlists") && (!openArtist || openPlaylist) && tracks.length > 0 &&
        <section aria-label="Search results" className="results">
          <div className="results-head"><span>#</span><span /><span>Title</span><span /><span>Time</span><span /><span /><span /><span /></div>
          {trackRows(tracks)}
        </section>}

      {view === "tracks" && openArtist && !openPlaylist && artistTab === "tracks" && openArtist.tracks.length > 0 &&
        <section aria-label="Artist tracks" className="results">
          <div className="artist-tracks-heading"><h3>Tracks</h3><span>{openArtist.tracks.length} {openArtist.tracks.length === 1 ? "track" : "tracks"}</span></div>
          <div className="results-head"><span>#</span><span /><span>Title</span><span /><span>Time</span><span /><span /><span /><span /></div>
          {trackRows(openArtist.tracks)}
        </section>}
      {view === "tracks" && openArtist && !openPlaylist && artistTab === "tracks" && openArtist.tracks.length === 0 &&
        <p className="results-status">No public tracks found.</p>}

      {view === "tracks" && openArtist && !openPlaylist && artistTab === "albums" &&
        <section aria-label="Artist albums" className="playlist-grid">
          {playlistCards(openArtist.albums, "album")}
        </section>}

      {view === "tracks" && openArtist && !openPlaylist && artistTab === "playlists" &&
        <section aria-label="Artist playlists" className="playlist-grid">
          {playlistCards(openArtist.playlists)}
        </section>}

      {(view === "tracks" || view === "playlists") && tracks.length === 0 && searchState === "idle" && !openArtist &&
        <section className="empty-state">
          {view === "tracks" ? <Music2 aria-hidden="true" /> : <ListMusic aria-hidden="true" />}
          <h2>{view === "tracks" ? "Find something to play" : "Find a playlist"}</h2>
          {view === "tracks" && <span>Search SoundCloud and YouTube</span>}
        </section>}
    </div>;

  const elapsed = seekDraft ?? position;
  const seekPercent = duration ? Math.max(0, Math.min(100, elapsed / duration * 100)) : 0;
  const isPlaying = playback === "playing";
  const selectedLiked = !!selected && library.some(entry =>
    entry.track.source === selected.source && entry.track.id === selected.id && entry.favourite);

  return <div className="app">
    <aside className="sidebar" aria-label="Navigation">
      <div className="brand"><img className="brand-mark" src={blackMascot} alt="" /><span>Fuzzy Music</span></div>
      <nav className="nav">
        <button aria-label="Search navigation" aria-current={view === "tracks" || view === "playlists" ? "page" : undefined} className="nav-item" onClick={() => switchView("tracks")}><Search />Search</button>
        <button aria-current={view === "library" ? "page" : undefined} className="nav-item" onClick={() => switchView("library")}><Library />Music library</button>
        <button aria-current={view === "favourites" ? "page" : undefined} className="nav-item" onClick={() => switchView("favourites")}><Heart />Favourites</button>
        <button aria-current={view === "settings" ? "page" : undefined} className="nav-item nav-settings" onClick={() => switchView("settings")}><Settings2 />Settings</button>
      </nav>
    </aside>

    <footer className="player" aria-label="Playback">
      {selected?.artworkUrl && <div className="player-ambient" key={selected.sourceUrl} aria-hidden="true">
        <img src={selected.artworkUrl} alt="" />
      </div>}
      <div className="player-track">
        <div className="now-playing" key={selected?.sourceUrl ?? "empty"}>
          <Artwork track={selected} size="large" />
          <div className="now-text"><strong>{selected ? <MarqueeText text={selected.title} /> : "No track selected"}</strong>
            {selected && <span>{artistLink(selected.author, artistUrlOf(selected), "artist-link inline")}</span>}</div>
        </div>
        {selected && <button className={selectedLiked ? "icon-btn liked" : "icon-btn"}
          title={selectedLiked ? "Remove current track from favourites" : "Favourite current track"}
          aria-label={selectedLiked ? "Remove current track from favourites" : "Favourite current track"}
          onClick={() => void toggleFavourite(selected)}><Heart /></button>}
      </div>

      <div className="timeline">
        <label htmlFor="position">Position</label>
        <div className={`seek-strip${selected ? "" : " idle"}`}>
          <div className="seek-marks" aria-hidden="true">
            <svg viewBox="0 0 1340 72" preserveAspectRatio="none">
              {seekMarks.map((height, index) => <line key={index}
                className={(index + .5) / seekMarks.length * 100 < seekPercent ? "elapsed" : undefined}
                x1={index * 10 + 5} x2={index * 10 + 5} y1={(72 - height) / 2} y2={(72 + height) / 2} />)}
            </svg>
            {selected && <span className="playhead" style={{ left: `${seekPercent}%` }} />}
          </div>
          <input id="position" type="range" min="0" max={duration ?? 1} step="1000"
            aria-valuetext={`${time(elapsed)} / ${duration === null ? "--:--" : time(duration)}`}
            value={seekDraft ?? Math.min(position, duration ?? 0)} disabled={!active || !seekable || !duration}
            onChange={event => setSeekDraft(Number(event.target.value))}
            onPointerCancel={() => setSeekDraft(null)}
            onBlur={() => setSeekDraft(null)}
            onPointerUp={event => { if (!active || !seekable || !duration) return; const value = Number(event.currentTarget.value); setSeekDraft(null); void control(generation => api.seek(generation, value)); }}
            onKeyUp={event => { if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(event.key)) { const value = Number(event.currentTarget.value); setSeekDraft(null); void control(generation => api.seek(generation, value)); } }} />
        </div>
        <output><span>{time(elapsed)}</span><span className="sr-only">{" / "}</span><span>{duration === null ? "--:--" : time(duration)}</span></output>
      </div>

      <div className="transport">
        <div className="transport-feedback">
          <p className="transport-status" role="status" aria-live="polite" title={statusText}>{statusText}</p>
          {queueIndex >= 0 && <span className="results-status">{queueIndex + 1} / {queue.length}</span>}
        </div>
        <div className="transport-buttons">
          <button className="icon-btn" title="Stop" onClick={() => void stop()} disabled={playback === "stopping"} aria-label="Stop"><StopIcon /></button>
          <button className="icon-btn" disabled={!settingsReady || queueIndex <= 0} onClick={() => skipQueue(-1)} aria-label="Previous track" title="Previous track"><SkipBack /></button>
          <button className="icon-btn transport-main" disabled={!active || controlling}
            aria-label={isPlaying ? "Pause" : "Resume"} title={isPlaying ? "Pause" : "Resume"}
            onClick={() => void control(generation => api.pause(generation, isPlaying))}>
            <span className="icon-swap" key={isPlaying ? "pause" : "play"} aria-hidden="true">
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </span>
          </button>
          <button className="icon-btn" disabled={!settingsReady || queueIndex < 0 || queueIndex + 1 >= queue.length} onClick={() => skipQueue(1)} aria-label="Next track" title="Next track"><SkipForward /></button>
          {selected ? <button className="icon-btn" title="Play again" aria-label="Play again" disabled={!settingsReady} onClick={() => {
            autoAdvance.current = true;
            void play(selected, true);
          }}><RotateCcw /></button> : <span className="icon-btn transport-spacer" aria-hidden="true" />}
        </div>

        <div className="levels">
        <div className="volume" ref={volumeControlRef}>
          <button className="volume-trigger icon-btn" aria-label="Volume controls" title="Volume"><Volume2 /><span>{Math.round(volumeDraft ?? volume)}%</span></button>
          <div className="volume-popup">
          <label htmlFor="volume" className="sr-only">Volume</label>
          <div className="volume-slider"><input id="volume" type="range" aria-orientation="vertical" min="0" max="100" step="1" value={volumeDraft ?? volume} disabled={!active}
            onChange={event => changeVolume(Number(event.target.value))} /></div>
          <output>{Math.round(volumeDraft ?? volume)}%</output>
          </div>
        </div>
        <div className="queue-control" ref={queuePopupRef}>
          <button className="icon-btn" aria-label="Queue" title={`Queue (${sessionQueue.length})`}
            aria-expanded={queueOpen} aria-controls="queue-popup" onClick={() => setQueueOpen(open => !open)}><ListMusic /></button>
          {queueOpen && <section id="queue-popup" className="queue-popup session-queue" aria-label="Session queue">
            <div className="queue-heading"><h2>Queue ({sessionQueue.length})</h2>
              <button className="row-play" aria-label="Close queue" title="Close queue" onClick={() => setQueueOpen(false)}><X /></button>
            </div>
            {!sessionQueue.length && <p className="results-status">Queue is empty.</p>}
            <ol>
              {sessionQueue.map((entry, index) => {
                const current = playbackOrigin.current === "session" && queueIndex === index;
                return <li key={entry.key} aria-current={current ? "true" : undefined}>
                  <Artwork track={entry.track} size="small" />
                  <div className="row-text"><strong>{entry.track.title}</strong><span>{artistLink(entry.track.author, artistUrlOf(entry.track), "artist-link inline")}</span></div>
                  <button className="row-play" disabled={!settingsReady} title={`Play queued ${entry.track.title}`}
                    aria-label={`Play queued ${entry.track.title}`} onClick={() => selectQueue(entry.key)}><PlayIcon /></button>
                  <button className="row-play" title={`Remove ${entry.track.title} from queue`}
                    aria-label={`Remove ${entry.track.title} from queue`} onClick={() => removeFromQueue(entry.key)}><Trash2 /></button>
                </li>;
              })}
            </ol>
          </section>}
        </div>
        </div>
      </div>
      {playError && playback !== "error" && <p className="player-error" role="alert">{playError}</p>}
      {settingsError && <p className="player-error" role="alert">{settingsError}</p>}
    </footer>
    {content}
  </div>;
}

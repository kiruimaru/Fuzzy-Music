#!/usr/bin/env bash
set -euo pipefail

case "$*" in
  --install)
    sudo pacman -S --needed mpv ffmpeg yt-dlp yt-dlp-ejs deno ca-certificates fuse2 webkit2gtk-4.1
    ;;
  "") ;;
  *) echo "Usage: $0 [--install]" >&2; exit 2 ;;
esac

missing=()
for tool in mpv ffmpeg ffprobe yt-dlp deno; do
  command -v "$tool" >/dev/null || missing+=("$tool")
done
if (( ${#missing[@]} )); then
  echo "Не найдены: ${missing[*]}. Запустите $0 --install" >&2
  exit 1
fi

# Match the default Linux extractor preference, including in-app updates.
managed="${XDG_DATA_HOME:-$HOME/.local/share}/io.github.kiruimaru.fuzzy-music/runtime/tools/yt-dlp"
extractor=yt-dlp
if [[ -x "$managed" ]]; then extractor=$managed; fi
echo "yt-dlp ($extractor)"
timeout 15 "${FUZZY_YTDLP:-$extractor}" --ignore-config --js-runtimes deno --version
deno --version
audio=$(mktemp --suffix=.wav)
trap 'rm -f -- "$audio"' EXIT
ffmpeg -nostdin -loglevel error -f lavfi -i anullsrc -t 1 -y "$audio"
ffprobe -v error -show_entries stream=codec_name "$audio"
timeout 10 "${FUZZY_MPV:-mpv}" --no-config --no-video --audio-fallback-to-null=no "$audio" || {
  echo "Проверьте аудиовыход и службу звука (PipeWire, PulseAudio или ALSA)." >&2
  exit 1
}
echo "Локальное воспроизведение проверено. Проверьте онлайн-трек в приложении."

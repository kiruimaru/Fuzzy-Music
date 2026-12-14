import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { api, safeMessage, type RuntimeStatus } from "./api";

export function RuntimeSetup({ settings = false }: { settings?: boolean }) {
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [system, setSystem] = useState(false);
  const [ffmpeg, setFfmpeg] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void api.runtimeStatus().then(value => { if (active) setStatus(value); }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!status || (!settings && (!status.supported || (status.ytDlp && status.mpv && status.youtubeJs !== false)))) return null;

  async function install() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setStatus(await api.installRuntime(system, ffmpeg));
      setNotice("Dependencies updated. Restart the app before playback.");
    }
    catch (failure) { setError(safeMessage(failure)); }
    finally { setBusy(false); }
  }

  return <section className="runtime-setup" aria-label="Runtime setup">
    <h3>Playback dependencies</h3>
    <dl className="runtime-status">
      <div><dt>yt-dlp</dt><dd>{status.ytDlp ? "Ready" : "Missing"}</dd></div>
      <div><dt>mpv</dt><dd>{status.mpv ? "Ready" : "Missing"}</dd></div>
      <div><dt>ffmpeg (FLAC)</dt><dd>{status.ffmpeg ? "Ready" : "Optional"}</dd></div>
      <div><dt>YouTube JS runtime</dt><dd>{status.youtubeJs ? "Detected" : "Missing"}</dd></div>
    </dl>
    {status.supported && (!status.mpv || !status.ffmpeg) && <label className="runtime-option">
      <input type="checkbox" checked={system} disabled={busy || !status.canInstallPackages}
        onChange={event => setSystem(event.target.checked)} />
      Install system packages (administrator approval)
    </label>}
    {system && !status.ffmpeg && <label className="runtime-option">
      <input type="checkbox" checked={ffmpeg} disabled={busy} onChange={event => setFfmpeg(event.target.checked)} />
      Include ffmpeg
    </label>}
    <div className="runtime-actions">
      {status.supported && (settings || !status.ytDlp || !status.mpv || (system && ffmpeg && !status.ffmpeg)) &&
        <button className="ghost" disabled={busy || (!settings && status.ytDlp && !system)} onClick={() => void install()}>
          <Download size={16} />{busy ? "Installing..." : status.ytDlp && status.mpv ? "Update yt-dlp" : "Install dependencies"}
        </button>}
      <button className="row-play" title="Check dependencies" aria-label="Check dependencies" disabled={busy}
        onClick={() => void api.runtimeStatus().then(setStatus).catch(failure => setError(safeMessage(failure)))}>
        <RefreshCw size={16} />
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {status.youtubeJs === false && <p role="alert">YouTube requires Deno 2.3+ or Node.js 22+ on PATH. Install one and restart the app.</p>}
    {status.supported && !status.canInstallPackages && !status.mpv && <p role="alert">Install mpv with your distribution's package manager.</p>}
  </section>;
}

// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RuntimeSetup } from "./RuntimeSetup";
import { api } from "./api";

vi.mock("./api", async original => ({
  ...await original<typeof import("./api")>(),
  api: { runtimeStatus: vi.fn(), installRuntime: vi.fn() },
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const missing = { supported: true, ytDlp: false, mpv: false, ffmpeg: false, canInstallPackages: true };

test("system packages require explicit consent and successful setup removes first-run panel", async () => {
  vi.mocked(api.runtimeStatus).mockResolvedValue(missing);
  vi.mocked(api.installRuntime).mockResolvedValue({ ...missing, ytDlp: true, mpv: true });
  render(<RuntimeSetup />);
  const button = await screen.findByRole("button", { name: "Install dependencies" });
  fireEvent.click(screen.getByLabelText("Install system packages (administrator approval)"));
  fireEvent.click(screen.getByLabelText("Include ffmpeg"));
  fireEvent.click(button);
  await waitFor(() => expect(api.installRuntime).toHaveBeenCalledWith(true, true));
  await waitFor(() => expect(screen.queryByLabelText("Runtime setup")).toBeNull());
});

test("download-only setup does not authorize system installation; failure permits retry", async () => {
  vi.mocked(api.runtimeStatus).mockResolvedValue(missing);
  vi.mocked(api.installRuntime).mockRejectedValue({ message: "Runtime download failed.", code: "source_unavailable", retryable: true });
  render(<RuntimeSetup />);
  fireEvent.click(await screen.findByRole("button", { name: "Install dependencies" }));
  await screen.findByRole("alert");
  expect(api.installRuntime).toHaveBeenCalledWith(false, false);
  expect(screen.getByRole("button", { name: "Install dependencies" }).hasAttribute("disabled")).toBe(false);
});

test("settings keeps ready dependency status available", async () => {
  vi.mocked(api.runtimeStatus).mockResolvedValue({ ...missing, ytDlp: true, mpv: true, ffmpeg: true });
  render(<RuntimeSetup settings />);
  expect(await screen.findByLabelText("Runtime setup")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Install dependencies" })).toBeNull();
});

test("settings can refresh yt-dlp without authorizing system packages", async () => {
  const ready = { ...missing, ytDlp: true, mpv: true, ffmpeg: true, youtubeJs: false };
  vi.mocked(api.runtimeStatus).mockResolvedValue(ready);
  vi.mocked(api.installRuntime).mockResolvedValue(ready);
  render(<RuntimeSetup settings />);
  fireEvent.click(await screen.findByRole("button", { name: "Update yt-dlp" }));
  await waitFor(() => expect(api.installRuntime).toHaveBeenCalledWith(false, false));
  expect(await screen.findByText("Dependencies updated. Restart the app before playback.")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Deno 2.3+");
});

test("Windows settings show the YouTube runtime requirement without Linux install controls", async () => {
  vi.mocked(api.runtimeStatus).mockResolvedValue({ ...missing, supported: false, ytDlp: true, mpv: true, youtubeJs: false });
  render(<RuntimeSetup settings />);
  expect(await screen.findByLabelText("Runtime setup")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Node.js 22+");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "Update yt-dlp" })).toBeNull();
});

test("startup explains missing YouTube support even with mpv and extractor installed", async () => {
  vi.mocked(api.runtimeStatus).mockResolvedValue({ ...missing, ytDlp: true, mpv: true, ffmpeg: true, youtubeJs: false });
  render(<RuntimeSetup />);
  expect((await screen.findByRole("alert")).textContent).toContain("Deno");
});

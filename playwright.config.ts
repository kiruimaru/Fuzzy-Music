import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit", launchOptions: {} } },
  ],
  use: {
    baseURL: "http://127.0.0.1:1420",
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: {
    command: "npm run dev -- --port 1420 --strictPort",
    url: "http://127.0.0.1:1420",
    reuseExistingServer: true,
  },
});

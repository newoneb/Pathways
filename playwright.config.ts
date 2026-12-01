// End-to-end tests (spec §19 Phase 8). Builds a fresh database with 300 synthetic profiles, starts
// the production build, and drives a real browser. Run `npm run build` first.
//   npm run e2e                                   local PGlite database (.data/e2e)
//   E2E_DATABASE_URL=postgres://…/exits_e2e npm run e2e   a real Postgres (production driver)
// Browser: `npx playwright install chromium`, or point PW_CHROME_PATH at an installed Chrome.
import { defineConfig } from "@playwright/test";

const PORT = 3200;
const pg = process.env.E2E_DATABASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...(process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH } } : {}),
  },
  webServer: {
    command: `npm run e2e:prepare && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/privacy`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: process.env.PW_SERVER_LOGS ? "pipe" : "ignore",
    env: {
      ...(pg ? { DATABASE_URL: pg } : { EXITS_DATA_DIR: ".data/e2e" }),
      EXITS_INCLUDE_SYNTHETIC: "1",
      EXITS_E2E: "1",
      RECOMPUTE_TOKEN: "e2e-token",
      SITE_URL: `http://localhost:${PORT}`,
    },
  },
});

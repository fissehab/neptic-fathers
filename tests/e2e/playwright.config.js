// Playwright e2e for the front end (DESIGN §6): Chromium and WebKit, against
// the app served with the synthetic fixtures (tests/e2e/serve.mjs).
// Run from the repo root: npx playwright test -c tests/e2e/playwright.config.js
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.NF_E2E_PORT || 4174);

export default {
  testDir: here,
  testMatch: /.*\.spec\.js$/,
  timeout: 30000,
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}/neptic-fathers/`, serviceWorkers: "block" },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: `node ${JSON.stringify(path.join(here, "serve.mjs"))} ${PORT}`,
    url: `http://127.0.0.1:${PORT}/neptic-fathers/`,
    reuseExistingServer: !process.env.CI,
    timeout: 20000,
  },
};

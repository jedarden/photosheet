// Playwright e2e config. On codinghome the browser is the shared remote one:
//   PW_TEST_CONNECT_WS_ENDPOINT=ws://bench:3001/ \
//   PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>' npx playwright test
// Elsewhere, `npx playwright install chromium` and run `npx playwright test`.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PHOTOSHEET_PORT || 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node scripts/serve.mjs --port ${PORT} --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 10_000,
  },
});

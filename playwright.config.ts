import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const port = 3101;

// Ephemeral per run: the e2e server only needs a value long enough for
// src/config.ts's min(16) check, and no secret of any kind belongs in source.
const sessionSecret = randomBytes(32).toString('hex');

// Containers and CI machines often ship a Chromium binary without Playwright's
// downloaded browser; prefer it when present so the suite runs offline.
const systemChromium =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  ['/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => existsSync(path));

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    launchOptions: systemChromium ? { executablePath: systemChromium } : {},
  },
  webServer: {
    command: 'npm run dev',
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(port),
      // In-memory: a persisted e2e database would accumulate links and hit the
      // free-plan limit on the second local run.
      DATABASE_PATH: ':memory:',
      BASE_URL: `http://127.0.0.1:${port}`,
      SESSION_SECRET: sessionSecret,
      GITHUB_CLIENT_ID: 'e2e-client-id',
      GITHUB_CLIENT_SECRET: 'e2e-client-secret',
      DEV_AUTH: '1',
      // The suite creates several links per run; the free-plan default of one
      // would turn later scenarios into limit errors.
      FREE_LINK_LIMIT: '50',
      // Several spec files create links against the same dev account; the
      // production default of 10 per day is too low for one full suite run.
      CREATE_RATE_LIMIT: '100',
      NODE_ENV: 'development',
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

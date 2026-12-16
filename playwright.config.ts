import { defineConfig, devices } from '@playwright/test';

const port = 3101;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(port),
      DATABASE_PATH: './data/e2e.db',
      BASE_URL: `http://127.0.0.1:${port}`,
      SESSION_SECRET: 'e2e-session-secret-not-for-production',
      DEV_AUTH: '1',
      NODE_ENV: 'development',
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

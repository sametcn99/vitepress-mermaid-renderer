import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 12_000 },
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: process.env.PREVIEW_URL
    ? undefined
    : {
        cwd: process.env.CONSUMER_ROOT,
        command: process.env.CONSUMER_ROOT
          ? 'node_modules/.bin/vitepress preview --host 127.0.0.1 --port 4173'
          : 'bun run smoke:preview',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
        timeout: 120_000,
      },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    ...(['firefox', 'webkit'] as const).map((browserName) => ({
      name: browserName,
      testIgnore: /(?:gallery|quality|stress)\.spec\.ts$/,
      use: { browserName },
    })),
  ],
});

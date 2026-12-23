import { defineConfig, devices } from '@playwright/test';

// With BASE_URL set, the same tests check a deployed site instead.
const liveUrl = process.env.BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: liveUrl ?? 'http://localhost:3000', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  ...(!liveUrl && {
    webServer: [
      {
        command: 'npm run start -w @lendingpro/api',
        url: 'http://localhost:3001/api/health',
        reuseExistingServer: true,
      },
      {
        command: 'npm run start -w @lendingpro/web',
        url: 'http://localhost:3000',
        reuseExistingServer: true,
      },
    ],
  }),
});

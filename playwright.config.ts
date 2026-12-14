import { defineConfig } from '@playwright/test';

// The smoke tests drive a real Claude run (Haiku, low effort), so they cost a few cents and need
// the Claude Code login. They use their own registry (tests/.e2e-data) and a temp project folder.
// Stop any other `next dev` in this folder first: Next allows one dev server per project.
const PORT = 3200;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 90_000 },
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: `npx next dev -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { STUDIO_DATA_DIR: 'tests/.e2e-data' },
  },
});

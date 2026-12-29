// Separate, synthetic-source-only qualification. No Manager generation,
// private reader environment, external server or corpus preparation.
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'xkore.spec.mjs',
  outputDir: './test-results/xkore',
  timeout: 45_000,
  expect: {timeout: 10_000},
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4333',
    browserName: 'chromium',
    viewport: {width:1440,height:1000},
    locale:'fr-CA',
    trace:'retain-on-failure',
    launchOptions: {
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
      args:['--no-sandbox','--disable-dev-shm-usage'],
    },
  },
  webServer: {
    command:'node scripts/serve-xkore-demo.mjs',
    url:'http://127.0.0.1:4333/api/health',
    reuseExistingServer:false,
    timeout:60_000,
  },
});

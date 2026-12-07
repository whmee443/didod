import { defineConfig } from '@playwright/test'

const requestedBrowser = process.env.PLAYWRIGHT_BROWSER
const browserName = requestedBrowser === 'firefox' || requestedBrowser === 'webkit' ? requestedBrowser : 'chromium'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName,
    headless: process.env.PLAYWRIGHT_HEADED !== '1',
    launchOptions: browserName === 'chromium'
      ? { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--enable-unsafe-swiftshader'] }
      : undefined,
  },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock', url: 'http://127.0.0.1:4173', reuseExistingServer: true },
})

import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
export default defineConfig({
  testMatch: '**/*.spec.js',
  workers: 1,
  reporter: 'list',
  timeout: 20000,
  use: {
    baseURL: 'http://127.0.0.1:4188/',
    launchOptions:
      !process.env.CI && existsSync('/usr/bin/chromium') ? { executablePath: '/usr/bin/chromium' } : {},
  },
  webServer: { command: 'node serve.js', port: 4188, env: { PORT: '4188' } },
})

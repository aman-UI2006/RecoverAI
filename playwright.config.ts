import { defineConfig, devices } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const pythonBin =
  process.env.PYTHON_BIN ||
  (fs.existsSync('.\\venv\\Scripts\\python.exe') ? '.\\venv\\Scripts\\python.exe' : 'python');

const resolveChromiumExecutable = (): string | undefined => {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return undefined;
  const cacheDir = path.join(localAppData, 'ms-playwright');
  for (const dir of ['chromium-1260', 'chromium-1208']) {
    const candidate = path.join(cacheDir, dir, 'chrome-win64', 'chrome.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
};

const chromiumExecutable = resolveChromiumExecutable();

export default defineConfig({
  testDir: './frontend/e2e',
  timeout: 60 * 1000,
  expect: {
    timeout: 10 * 1000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromiumExecutable ? { launchOptions: { executablePath: chromiumExecutable } } : {}),
      },
    },
  ],
  webServer: [
    {
      command: `${pythonBin} -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`,
      url: 'http://127.0.0.1:8000/health',
      reuseExistingServer: true,
      timeout: 30 * 1000,
    },
    {
      command: 'npm run dev --prefix frontend',
      url: 'http://localhost:3000',
      reuseExistingServer: true,
      timeout: 30 * 1000,
    },
  ],
});

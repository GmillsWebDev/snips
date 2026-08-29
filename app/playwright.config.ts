import { config as loadEnv } from 'dotenv'
import { defineConfig, devices } from '@playwright/test'

// Playwright's own config/setup files run in plain Node, not through Vite —
// .env.test/.env.test.local are never auto-loaded here the way SvelteKit's
// dev/build server loads them. Load both explicitly, most-specific last so
// .env.test.local (the real secrets) wins over .env.test (public-safe values).
loadEnv({ path: '.env.test' })
loadEnv({ path: '.env.test.local', override: true })

const baseURL = process.env.PUBLIC_APP_URL ?? 'http://localhost:4173'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: 'html',

  // A single `vite preview` process backs every worker (one shared webServer,
  // not one per worker) — confirmed the hard way: once the suite grew past a
  // couple of spec files, several workers' page.goto() all hit it at once and
  // every single one timed out waiting for the initial `load` event, not just
  // the slow one. Dropping to workers: 2 fixed that, but surfaced a second,
  // nastier issue: two tests sharing the same storageState file (both admin
  // action tests logged in as the same seeded owner) run in genuinely
  // parallel browser contexts loading the identical Supabase session/refresh
  // token — the accept/reject POST returned normally with no client-visible
  // error, but the DB write silently never took, consistent with one
  // context's token rotation invalidating the other's mid-request. Real
  // tests also hit a real remote Supabase project per request, not a local
  // mock, which compounds both problems. workers: 1 fixes both at once by
  // fully serializing — worth revisiting once there's a real CI runner, more
  // storageState files, and a reason to care about speed over safety.
  workers: 1,

  // Default is 5s — too tight for the very first request or two against a
  // genuinely fresh build+preview server. Confirmed directly: with a warm
  // `build/` dir already on disk, login is fast and reliable every time;
  // deleting .svelte-kit/build first and re-running reproduced a real
  // timeout even at 10s, purely from cold SSR module resolution on Vite's
  // side, not network latency or an app bug (server logs showed no error,
  // the response came back 200 as expected, it just arrived late). CI always
  // builds from scratch (reuseExistingServer is off there), so the first
  // run or two after a cold CI checkout is the realistic worst case — 15s
  // plus the retries already configured below is the actual safety net,
  // not a guarantee this can never time out on a slower CI runner.
  expect: {
    timeout: 15_000,
  },

  use: {
    baseURL,
    trace: 'on-first-retry',
  },

  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],

  // Runs against a real production build (npm run build && npm run preview),
  // matching what's actually deployed via Netlify, rather than dev-mode Vite.
  // --mode test makes Vite load .env.test/.env.test.local instead of the
  // default .env/.env.production.
  webServer: {
    command: 'npm run build -- --mode test && npm run preview -- --mode test',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})

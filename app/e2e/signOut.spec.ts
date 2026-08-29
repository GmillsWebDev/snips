import { test, expect } from '@playwright/test'
import { ownerAuthFile } from './utils/authFiles'

// Testing plan §3 — sign out clears session correctly.
//
// Real, previously-undiscovered gap found while locating the sign-out
// trigger for this test: `/signout` (a real, working POST form action —
// `(public)/signout/+page.server.ts` calls `locals.supabase.auth.signOut()`
// and redirects to /login) is never linked from anywhere in the app — no
// nav button, no menu item, in either the customer or admin area. There's
// also a dead client-side `signOut()` helper in `$lib/utils/auth.ts` that
// calls `supabase.auth.signOut()` directly but is never imported anywhere.
// Net effect: today, a real user has no way to sign out through the actual
// UI, only by navigating to /signout directly. Flagged, not fixed here —
// out of scope for a testing pass; worth a small follow-up to wire a real
// sign-out link into the nav components.
//
// This test exercises the underlying mechanism directly (it does work once
// reached), which is the part actually worth regression-testing regardless
// of where a future nav link points.
test.use({ storageState: ownerAuthFile })

test('submitting /signout clears the session — a subsequent admin page redirects to /login', async ({ page }) => {
  await page.goto('/signout')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)

  await page.goto('/admin/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

import { test, expect } from '@playwright/test'
import { ownerAuthFile, customerAuthFile } from './utils/authFiles'

// Testing plan §3 — redirect logic: unauthenticated stays on /login;
// logged-in owner hitting /login → /admin/dashboard; logged-in customer →
// /dashboard.
//
// No real Resend sends involved — pure redirect-logic checks against
// already-established sessions (storageState) or no session at all.

test.describe('unauthenticated', () => {
  test('stays on /login, no redirect', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  })

  test('a customer-area page redirects to /login with redirectTo', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login\?redirectTo=/)
    expect(new URL(page.url()).searchParams.get('redirectTo')).toBe('/dashboard')
  })

  test('an admin-area page redirects to /login', async ({ page }) => {
    await page.goto('/admin/dashboard')
    await expect(page).toHaveURL(/\/login/)
  })
})

test.describe('already logged in as owner', () => {
  test.use({ storageState: ownerAuthFile })

  // Regression test: (public)/+layout.server.ts's own auth-route guard used
  // to unconditionally redirect(303, '/dashboard') for any logged-in user
  // hitting /login, /register, or /forgot-password — bypassing
  // postAuthRedirectPath entirely, since a layout load's redirect fires
  // before the page's own load ever runs. An owner landing on /login while
  // already signed in got dropped onto the *customer* /dashboard instead of
  // /admin/dashboard — the exact bug class "Auth Flow Hardening, Continued"
  // (PROJECT-LOG.md) was supposed to have closed everywhere, just missed in
  // this one file. Fixed by routing this guard through
  // postAuthRedirectPath too, instead of a hardcoded '/dashboard'.
  test('hitting /login redirects to /admin/dashboard, not /dashboard', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveURL(/\/admin\/dashboard/)
  })

  test('hitting /register redirects to /admin/dashboard', async ({ page }) => {
    await page.goto('/register')
    await expect(page).toHaveURL(/\/admin\/dashboard/)
  })

  test('hitting /forgot-password redirects to /admin/dashboard', async ({ page }) => {
    await page.goto('/forgot-password')
    await expect(page).toHaveURL(/\/admin\/dashboard/)
  })
})

test.describe('already logged in as customer', () => {
  test.use({ storageState: customerAuthFile })

  test('hitting /login redirects to /dashboard', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveURL(/\/dashboard/)
  })

  test('hitting /admin/dashboard is blocked with a real 403, not silently rendered', async ({ page }) => {
    // (admin)/+layout.server.ts's guard is error(403, ...), not a redirect —
    // the URL stays at /admin/dashboard, but +error.svelte renders instead
    // of real dashboard content. Confirms both the block itself and that a
    // real, styled +error.svelte exists (testing plan §11 — "worth checking
    // it's actually built, since CLAUDE.md doesn't mention it").
    const res = await page.goto('/admin/dashboard')
    expect(res?.status()).toBe(403)
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Today' })).not.toBeVisible()
  })
})

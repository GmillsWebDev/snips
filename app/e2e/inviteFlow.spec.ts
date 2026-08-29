import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'

// Testing plan §3 — Invite flow → set password → /admin/dashboard. This is
// the standardised owner-onboarding path (see PROJECT-LOG.md "Auth Flow
// Hardening, Continued" — decided 2026-08-19 to use Supabase's real Invite
// flow rather than the manual-add-plus-reset workaround that caused a real
// incident). Shares the same hardened /auth/confirm route as
// registerConfirmLogin.spec.ts/forgotPasswordReset.spec.ts, driven via
// generateLink() rather than a real email — same no-real-inbox approach,
// and (like magic link) not subject to the public signUp()/
// resetPasswordForEmail() mailer rate limit since it's an admin API call.

test('invited owner sets a password and lands on /admin/dashboard', async ({ page, context }) => {
  const admin = adminClient()
  const email = `playwright-invite-${Date.now()}@jottem-test.dev`
  let userId: string | undefined
  let shopId: string | undefined

  try {
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'invite',
      email,
    })
    expect(linkErr).toBeNull()
    const tokenHash = linkData?.properties?.hashed_token
    expect(tokenHash).toBeTruthy()
    userId = linkData?.user?.id
    if (!userId) throw new Error('generateLink(invite) returned no user id')

    // Matches the real invite email template's link shape (see
    // PROJECT-LOG.md "Auth Flow Hardening, Continued") — lands the invited
    // owner on the same "set your password" form the recovery flow uses.
    const verificationType = linkData?.properties?.verification_type ?? 'invite'

    // The invited user needs an owner role for postAuthRedirectPath to
    // route them to /admin/dashboard rather than /dashboard after they set
    // their password — mirrors what onboarding.md's real Invite step does
    // (create the shop/role first, then invite).
    const { data: shop, error: shopErr } = await admin
      .from('shops')
      .insert({ owner_id: userId, name: 'Playwright Invite Shop', slug: `playwright-invite-${Date.now()}`, plan_type: 'solo' })
      .select('id')
      .single()
    if (shopErr || !shop) throw shopErr ?? new Error('Throwaway shop insert returned no row')
    shopId = shop.id
    const { error: roleErr } = await admin.from('user_roles').insert({ user_id: userId, shop_id: shop.id, role: 'owner' })
    if (roleErr) throw roleErr

    await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=${verificationType}&next=/reset-password`)
    await expect(page).toHaveURL(/\/reset-password/)

    const newPassword = 'PlaywrightInviteOwner123!'
    await page.getByLabel(/^New password/).fill(newPassword)
    await page.getByLabel(/^Confirm new password/).fill(newPassword)
    await page.getByRole('button', { name: 'Update password' }).click()

    await expect(page).toHaveURL(/\/admin\/dashboard/)

    // Confirms it's a real, usable password too, not just a one-time
    // session from the invite token itself.
    await context.clearCookies()
    await page.goto('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(newPassword)
    await page.getByRole('button', { name: /sign in/i }).click()
    await expect(page).toHaveURL(/\/admin\/dashboard/)
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId)
  }
})

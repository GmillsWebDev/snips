import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { TEST_SHOP_SLUG, SERVICE_NAME } from './seed/seedTestShop'

// P0 §4 — a guest who booked without an account can "log in" via the magic
// link send-guest-booking-link emails them, landing back on their own
// booking authenticated.
//
// Doesn't call the real send-guest-booking-link edge function — that would
// only prove Resend accepted the send, not that the auth mechanism itself
// works, and needs a deliverable recipient address. Instead drives the same
// admin.generateLink({ type: 'magiclink' }) + /auth/confirm path the edge
// function's own action_link ultimately resolves to (verifyOtp doesn't care
// whether the token_hash arrived via a real click or a direct navigation) —
// matching this project's established no-real-inbox approach for auth-flow
// tests (see PROJECT-LOG.md "Staging Environment"). Unlike register/reset,
// generateLink({ type: 'magiclink' }) isn't subject to the public signUp()/
// resetPasswordForEmail() rate limit, so this test can run repeatedly.
//
// /book/[slug]/confirm itself has no auth guard (it's keyed on booking id +
// shop slug alone), so landing there proves nothing about the session — the
// real assertion is that /dashboard, which does guard on auth, now loads
// without bouncing to /login and shows the booking, proving both the magic
// link auth *and* resolveCustomerRows' email-fallback patch onto the
// pre-existing guest customer row worked.

test('a guest can authenticate via their booking magic link and see it on their dashboard', { tag: '@email' }, async ({ page }) => {
  const admin = adminClient()
  const guestEmail = `playwright-guest-${Date.now()}@jottem-test.dev`
  let bookingId: string | undefined
  let customerId: string | undefined
  let guestUserId: string | undefined

  try {
    const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
    if (!shop) throw new Error('Test shop not found — has the setup project run?')

    const [{ data: barber }, { data: service }] = await Promise.all([
      admin.from('barbers').select('id').eq('shop_id', shop.id).single(),
      admin.from('services').select('id, duration_minutes').eq('shop_id', shop.id).single(),
    ])
    if (!barber) throw new Error('Test barber not found')
    if (!service) throw new Error('Test service not found')

    const { data: chair } = await admin.from('chairs').select('id').eq('barber_id', barber.id).single()
    if (!chair) throw new Error('Test chair not found')

    const { data: customer, error: customerErr } = await admin
      .from('customers')
      .insert({
        shop_id: shop.id,
        first_name: 'Playwright',
        last_name: 'Guest',
        email: guestEmail,
        phone: '07700900001',
        is_guest: true,
      })
      .select('id')
      .single()
    if (customerErr || !customer) throw customerErr ?? new Error('Guest customer insert returned no row')
    customerId = customer.id

    const startAt = new Date()
    startAt.setUTCDate(startAt.getUTCDate() + 5)
    startAt.setUTCHours(11, 0, 0, 0)
    const endAt = new Date(startAt.getTime() + service.duration_minutes * 60_000)

    const { data: booking, error: bookingErr } = await admin
      .from('bookings')
      .insert({
        shop_id: shop.id,
        customer_id: customer.id,
        barber_id: barber.id,
        chair_id: chair.id,
        service_id: service.id,
        status: 'pending',
        start_at: startAt.toISOString(),
        end_at: endAt.toISOString(),
      })
      .select('id')
      .single()
    if (bookingErr || !booking) throw bookingErr ?? new Error('Guest booking insert returned no row')
    bookingId = booking.id

    const redirectTo = `/book/${TEST_SHOP_SLUG}/confirm?id=${bookingId}`
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: guestEmail,
      options: { redirectTo },
    })
    expect(linkErr).toBeNull()
    const tokenHash = linkData?.properties?.hashed_token
    expect(tokenHash).toBeTruthy()
    guestUserId = linkData?.user?.id

    // Real finding, not an assumption: for an email with no prior auth user
    // (the normal case for a first-time guest), GoTrue's actual
    // verification_type comes back as 'signup', not 'magiclink' — confirmed
    // by inspecting generateLink()'s own response, and it's exactly what
    // Supabase embeds as the `type` param in the production action_link
    // send-guest-booking-link emails too. Passing the literal 'magiclink'
    // request type to verifyOtp fails with "Email link is invalid or has
    // expired" — use the type Supabase actually assigned instead.
    const verificationType = linkData?.properties?.verification_type ?? 'magiclink'

    await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=${verificationType}&next=${encodeURIComponent(redirectTo)}`)
    await expect(page).toHaveURL(new RegExp(`/book/${TEST_SHOP_SLUG}/confirm`))
    await expect(page.getByText(SERVICE_NAME)).toBeVisible()

    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByText(SERVICE_NAME)).toBeVisible()
  } finally {
    if (bookingId) {
      await admin.from('notification_log').delete().eq('booking_id', bookingId)
      await admin.from('bookings').delete().eq('id', bookingId)
    }
    if (customerId) await admin.from('customers').delete().eq('id', customerId)
    if (guestUserId) await admin.auth.admin.deleteUser(guestUserId)
  }
})

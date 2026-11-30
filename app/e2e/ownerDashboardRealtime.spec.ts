import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { ownerAuthFile } from './utils/authFiles'
import { TEST_SHOP_SLUG } from './seed/seedTestShop'

// Regression test for two real, previously-shipped-broken issues with the
// admin dashboard's live-refresh (postgres_changes on `bookings`,
// (admin)/admin/dashboard/+page.svelte):
//
// 1. `bookings` was never added to the supabase_realtime publication on
//    either prod or staging — confirmed via pg_publication_tables returning
//    zero rows on both. Fixed via
//    20260829000001_bookings_realtime_publication.sql.
// 2. Found *while verifying fix #1*, and more consequential: even with the
//    publication fixed, the channel joined and reported "Subscribed to
//    PostgreSQL" successfully, but no event was ever actually delivered.
//    Captured the raw WebSocket frames to diagnose (not guessed) — the
//    phx_join payload had no access_token, meaning the realtime connection
//    was authenticating as `anon`, which has no matching bookings RLS
//    policy. RLS gates event *delivery*, not just channel *subscription*,
//    so this failed silently with no error anywhere. Fixed in the component
//    by explicitly calling `supabase.realtime.setAuth(session.access_token)`
//    before subscribing, rather than assuming the client library syncs it
//    automatically in time. See PROJECT-LOG.md "Staging Environment" for
//    how the publication gap was originally found, and the dashboard
//    component's own comment for the access-token fix.
//
// This test proves both fixes live: insert a booking directly via the admin
// client (bypassing the UI entirely), then assert the already-open
// dashboard page picks up the new pending count on its own. Deliberately
// does NOT call page.reload() anywhere — a reload would make this pass even
// with either bug back, since the load function itself was always correct;
// only the realtime *push* is what's actually under test.
test.use({ storageState: ownerAuthFile })

test('admin dashboard live-updates the pending count when a booking is inserted, no reload', { tag: '@email' }, async ({ page }) => {
  const admin = adminClient()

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
  const { data: customer } = await admin.from('customers').select('id').eq('shop_id', shop.id).limit(1).single()
  if (!customer) throw new Error('Test customer not found')

  // Wait for the channel's own "Subscribed to PostgreSQL" confirmation
  // before inserting, rather than racing it — Realtime doesn't replay
  // events that happened before a subscription was fully live.
  const subscribed = new Promise<void>((resolve) => {
    page.on('websocket', (ws) => {
      ws.on('framereceived', (f) => {
        if (typeof f.payload === 'string' && f.payload.includes('Subscribed to PostgreSQL')) resolve()
      })
    })
  })

  await page.goto('/admin/dashboard')
  await subscribed

  const pendingStat = page.locator('.stats__card', { hasText: 'Pending' }).locator('.stats__value')
  const startingCount = Number(await pendingStat.textContent())

  // Scheduled for later today (Europe/London) so it lands inside the
  // dashboard's day-bounded stats query, not just "any booking anywhere".
  const startAt = new Date()
  startAt.setUTCHours(12, 0, 0, 0)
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
  if (bookingErr || !booking) throw bookingErr ?? new Error('Booking insert returned no row')

  try {
    await expect(pendingStat).toHaveText(String(startingCount + 1))
  } finally {
    await admin.from('notification_log').delete().eq('booking_id', booking.id)
    await admin.from('bookings').delete().eq('id', booking.id)
  }
})

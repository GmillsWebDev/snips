import { adminClient } from './adminClient'
import { TEST_SHOP_SLUG, CUSTOMER_EMAIL } from '../seed/seedTestShop'

// Creates one pending booking directly against the seeded fixture shop,
// bypassing the public booking UI entirely — for tests that are exercising
// admin actions (accept/reject/etc.), not the booking-creation flow itself
// (that's booking.spec.ts/customerBooking.spec.ts's job). Callers must pass
// a distinct startAt per concurrently-running test to avoid colliding with
// the bookings_no_overlap exclusion constraint on the shared fixture barber.
export async function createTestBooking(startAt: string): Promise<{ bookingId: string; cleanup: () => Promise<void> }> {
  const admin = adminClient()

  const { data: shop, error: shopErr } = await admin
    .from('shops')
    .select('id')
    .eq('slug', TEST_SHOP_SLUG)
    .single()
  if (shopErr || !shop) throw shopErr ?? new Error('Test shop not found — has the setup project run?')

  const [{ data: barber, error: barberErr }, { data: service, error: serviceErr }, { data: customer, error: customerErr }] =
    await Promise.all([
      admin.from('barbers').select('id').eq('shop_id', shop.id).single(),
      admin.from('services').select('id, duration_minutes').eq('shop_id', shop.id).single(),
      admin.from('customers').select('id').eq('shop_id', shop.id).eq('email', CUSTOMER_EMAIL).single(),
    ])
  if (barberErr || !barber) throw barberErr ?? new Error('Test barber not found')
  if (serviceErr || !service) throw serviceErr ?? new Error('Test service not found')
  if (customerErr || !customer) throw customerErr ?? new Error('Test customer not found')

  const { data: chair, error: chairErr } = await admin
    .from('chairs')
    .select('id')
    .eq('barber_id', barber.id)
    .single()
  if (chairErr || !chair) throw chairErr ?? new Error('Test chair not found')

  const endAt = new Date(new Date(startAt).getTime() + service.duration_minutes * 60_000).toISOString()

  const { data: booking, error: bookingErr } = await admin
    .from('bookings')
    .insert({
      shop_id: shop.id,
      customer_id: customer.id,
      barber_id: barber.id,
      chair_id: chair.id,
      service_id: service.id,
      status: 'pending',
      start_at: startAt,
      end_at: endAt,
    })
    .select('id')
    .single()
  if (bookingErr || !booking) throw bookingErr ?? new Error('Booking insert returned no row')

  const cleanup = async () => {
    await admin.from('notification_log').delete().eq('booking_id', booking.id)
    await admin.from('bookings').delete().eq('id', booking.id)
  }

  return { bookingId: booking.id, cleanup }
}

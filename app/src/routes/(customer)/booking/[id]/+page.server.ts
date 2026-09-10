import { error, fail, redirect } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { resolveCustomerRows } from '$lib/server/resolveCustomerIds'
import type { PageServerLoad, Actions } from './$types'

export type CancellationStatus = {
  blocked: boolean
  warning: boolean
  wording: string | null
}

// Shared by both `load` (to drive the UI) and the `cancel` action (the
// actual enforcement) — the action re-derives this itself rather than
// trusting anything computed during load, since that's a separate request
// and the clock (or the shop's policy) may have moved on in between.
async function getCancellationStatus(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  shopId: string,
  startAt: string,
): Promise<CancellationStatus> {
  const { data: prefs } = await admin
    .from('shop_preferences')
    .select('cancellation_policy_enabled, cancellation_charge_hours, cancellation_block_hours, cancellation_policy_wording')
    .eq('shop_id', shopId)
    .single()

  if (!prefs || !prefs.cancellation_policy_enabled) {
    return { blocked: false, warning: false, wording: null }
  }

  const hoursUntilStart = (new Date(startAt).getTime() - Date.now()) / 3_600_000

  const blocked = prefs.cancellation_block_hours > 0 && hoursUntilStart <= prefs.cancellation_block_hours
  const warning = !blocked && hoursUntilStart <= prefs.cancellation_charge_hours

  return { blocked, warning, wording: prefs.cancellation_policy_wording }
}

export type BookingStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'completed' | 'no_show'

export type DiscountCode = {
  code: string
  discountType: 'percentage' | 'fixed'
  discountValue: number
  discountAmountPence: number
}

export type LoyaltyTier = {
  name: string
  rewardDescription: string
  discountAmountPence: number
}

export type BookingDetail = {
  id: string
  status: BookingStatus
  date: string
  time: string
  notes: string | null
  cancellationReason: string | null
  service: {
    name: string
    durationMinutes: number
    pricePence: number
  }
  barberName: string
  chairLabel: string | null
}

const TIMEZONE = 'Europe/London'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone: TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const load: PageServerLoad = async ({ params, locals, parent }) => {
  await parent()

  const { user } = await locals.safeGetSession()
  if (!user) return redirect(303, '/login')

  const admin = createSupabaseAdminClient()

  // A person can have one customers row per shop — resolve all of them so a
  // booking at any shop they've used is recognised as theirs.
  const customerRows = await resolveCustomerRows(admin, user.id, user.email)
  if (customerRows.length === 0) error(403, 'Forbidden')

  const { data, error: bookingError } = await admin
    .from('bookings')
    .select(`
      id,
      customer_id,
      shop_id,
      status,
      start_at,
      notes,
      cancellation_reason,
      discount_code_id,
      discount_amount_pence,
      loyalty_tier_id,
      loyalty_discount_amount_pence,
      services ( name, duration_minutes, price_pence ),
      barbers ( name ),
      chairs ( label )
    `)
    .eq('id', params.id)
    .single()

  if (bookingError || !data) error(404, 'Booking not found')
  if (!customerRows.some(row => row.id === data.customer_id)) error(403, 'Forbidden')

  const cancellation = await getCancellationStatus(admin, data.shop_id, data.start_at)

  type RawData = typeof data & {
    discount_code_id: string | null
    discount_amount_pence: number | null
    loyalty_tier_id: string | null
    loyalty_discount_amount_pence: number | null
  }
  const raw = data as unknown as RawData

  let discountCode: DiscountCode | null = null
  if (raw.discount_code_id) {
    const { data: dc } = await admin
      .from('discount_codes')
      .select('code, discount_type, discount_value')
      .eq('id', raw.discount_code_id)
      .maybeSingle()

    if (dc) {
      discountCode = {
        code: dc.code as string,
        discountType: dc.discount_type as 'percentage' | 'fixed',
        discountValue: dc.discount_value as number,
        discountAmountPence: raw.discount_amount_pence ?? 0,
      }
    }
  }

  let loyaltyTier: LoyaltyTier | null = null
  if (raw.loyalty_tier_id) {
    const { data: lt } = await admin
      .from('loyalty_reward_tiers')
      .select('name, reward_description')
      .eq('id', raw.loyalty_tier_id)
      .maybeSingle()

    if (lt) {
      loyaltyTier = {
        name: lt.name as string,
        rewardDescription: lt.reward_description as string,
        discountAmountPence: raw.loyalty_discount_amount_pence ?? 0,
      }
    }
  }

  const booking: BookingDetail = {
    id: data.id,
    status: data.status as BookingStatus,
    date: formatDate(data.start_at),
    time: formatTime(data.start_at),
    notes: data.notes ?? null,
    cancellationReason: data.cancellation_reason ?? null,
    service: {
      name: (data.services as unknown as { name: string; duration_minutes: number; price_pence: number } | null)?.name ?? '',
      durationMinutes: (data.services as unknown as { name: string; duration_minutes: number; price_pence: number } | null)?.duration_minutes ?? 0,
      pricePence: (data.services as unknown as { name: string; duration_minutes: number; price_pence: number } | null)?.price_pence ?? 0,
    },
    barberName: (data.barbers as unknown as { name: string } | null)?.name ?? '',
    chairLabel: (data.chairs as unknown as { label: string } | null)?.label ?? null,
  }

  return { booking, discountCode, loyaltyTier, cancellation }
}

export const actions: Actions = {
  cancel: async ({ params, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(401, { error: 'Not authenticated' })

    const admin = createSupabaseAdminClient()

    const customerRows = await resolveCustomerRows(admin, user.id, user.email)
    if (customerRows.length === 0) return fail(403, { error: 'Forbidden' })

    const { data: booking, error: fetchErr } = await admin
      .from('bookings')
      .select('id, customer_id, shop_id, start_at, status')
      .eq('id', params.id)
      .single()

    if (fetchErr || !booking) return fail(404, { error: 'Booking not found' })
    if (!customerRows.some(row => row.id === booking.customer_id)) return fail(403, { error: 'Forbidden' })

    if (booking.status !== 'pending' && booking.status !== 'accepted') {
      return fail(400, { error: 'This booking cannot be cancelled' })
    }

    // Re-derived independently from load's own copy — this is a separate
    // request, and it's the only place that actually matters: a hidden
    // cancel button is just UX, this check is the real enforcement.
    const cancellation = await getCancellationStatus(admin, booking.shop_id, booking.start_at)
    if (cancellation.blocked) {
      return fail(403, {
        error: cancellation.wording ?? 'This booking is too close to cancel online. Please contact us directly.',
      })
    }

    const cancellationReason = cancellation.warning
      ? 'Cancelled by customer within the shop’s cancellation policy window'
      : 'Cancelled by customer'

    const { error: updateErr } = await admin
      .from('bookings')
      .update({ status: 'cancelled', cancellation_reason: cancellationReason })
      .eq('id', params.id)

    if (updateErr) return fail(500, { error: 'Could not cancel the booking. Please try again.' })

    return redirect(303, '/dashboard')
  },
}

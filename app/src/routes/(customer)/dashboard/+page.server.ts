import { fail, redirect } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import type { PageServerLoad, Actions } from './$types'

export type BookingStatus = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'no_show' | 'rejected'

export type UpcomingBooking = {
  id: string
  date: string
  time: string
  status: 'pending' | 'accepted'
  notes: string | null
  service: {
    name: string
    durationMinutes: number
    pricePence: number
  }
  finalPricePence: number
  discountCodeId: string | null
  loyaltyTierId: string | null
  loyaltyDiscountAmountPence: number | null
  barberName: string
  chairLabel: string | null
  shopSlug: string | null
}

export type PastBooking = {
  id: string
  date: string
  time: string
  status: BookingStatus
  service: { name: string }
  hasReview: boolean
}

export type LoyaltyLogEntry = {
  id: string
  change: number
  reason: string
  createdAt: string
  serviceName: string | null
}

export type WaitlistEntry = {
  id: string
  requestedDate: string
  requestedDateRaw: string
  status: 'waiting' | 'notified'
  position: number
  expiresAt: string | null
  serviceId: string
  serviceName: string
  shopName: string
  shopSlug: string | null
}

const TIMEZONE = 'Europe/London'

function todayInLondon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date())
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone: TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone: TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// e.g. "Mon 26 May 2026" — no comma, unlike the default en-GB weekday format
function formatWaitlistDate(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: TIMEZONE }).format(d)
  const rest = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIMEZONE }).format(d)
  return `${weekday} ${rest}`
}

// e.g. "14:30 26 May"
function formatExpiresAt(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-GB', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' })
  const date = d.toLocaleDateString('en-GB', { timeZone: TIMEZONE, day: '2-digit', month: 'short' })
  return `${time} ${date}`
}

type RawLoyaltyLogRow = {
  id: string
  change: number
  reason: string
  created_at: string
  bookings: { services: { name: string } | null } | null
}

type RawWaitlistRow = {
  id: string
  requested_date: string
  status: string
  notified_at: string | null
  expires_at: string | null
  position: number
  service_id: string
  services: { name: string } | null
  shops: { name: string; slug: string } | null
}

export const load: PageServerLoad = async ({ locals, parent }) => {
  await parent()

  const { user } = await locals.safeGetSession()
  if (!user) return redirect(303, '/login')

  const admin = createSupabaseAdminClient()

  const { data: customerByUserId, error: customerError } = await locals.supabase
    .from('customers')
    .select('id, shop_id, loyalty_points')
    .eq('user_id', user.id)
    .maybeSingle()

  if (customerError) throw customerError

  let customerId: string | null = customerByUserId?.id ?? null
  let shopId: string | null = customerByUserId?.shop_id ?? null
  let loyaltyPoints: number = customerByUserId?.loyalty_points ?? 0

  if (!customerId && user.email) {
    const { data: customerByEmail } = await admin
      .from('customers')
      .select('id, shop_id, loyalty_points')
      .eq('email', user.email)
      .maybeSingle()

    if (customerByEmail) {
      await admin
        .from('customers')
        .update({ user_id: user.id, is_guest: false })
        .eq('id', customerByEmail.id)
      customerId = customerByEmail.id
      shopId = customerByEmail.shop_id
      loyaltyPoints = customerByEmail.loyalty_points ?? 0
    }
  }

  if (!customerId) {
    return {
      upcomingBookings: [] as UpcomingBooking[],
      pastBookings: [] as PastBooking[],
      loyaltyEnabled: false,
      loyaltyPoints: 0,
      loyaltyLog: [] as LoyaltyLogEntry[],
      waitlistEntries: [] as WaitlistEntry[],
    }
  }

  const now = new Date().toISOString()
  const custShopId = shopId ?? ''

  const [upcomingResult, pastResult, loyaltyPrefsResult, loyaltyLogResult, waitlistResult] = await Promise.all([
    locals.supabase
      .from('bookings')
      .select(`
        id,
        start_at,
        status,
        notes,
        discount_code_id,
        discount_amount_pence,
        loyalty_tier_id,
        loyalty_discount_amount_pence,
        services ( name, duration_minutes, price_pence ),
        barbers ( name ),
        chairs ( label ),
        shops ( slug )
      `)
      .eq('customer_id', customerId)
      .in('status', ['pending', 'accepted'])
      .gte('start_at', now)
      .order('start_at', { ascending: true }),

    locals.supabase
      .from('bookings')
      .select(`
        id,
        start_at,
        status,
        services ( name ),
        reviews ( id )
      `)
      .eq('customer_id', customerId)
      .or(`status.in.(completed,cancelled,no_show,rejected),and(status.in.(pending,accepted),start_at.lt.${now})`)
      .order('start_at', { ascending: false }),

    admin
      .from('shop_preferences')
      .select('loyalty_enabled')
      .eq('shop_id', custShopId)
      .single(),

    admin
      .from('loyalty_points_log')
      .select('id, change, reason, created_at, bookings ( services ( name ) )')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(5),

    admin
      .from('waitlist_entries')
      .select('id, requested_date, status, notified_at, expires_at, position, service_id, services ( name ), shops ( name, slug )')
      .eq('customer_id', customerId)
      .in('status', ['waiting', 'notified'])
      .gte('requested_date', todayInLondon())
      .order('requested_date', { ascending: true }),
  ])

  if (upcomingResult.error) throw upcomingResult.error
  if (pastResult.error) throw pastResult.error
  if (waitlistResult.error) throw waitlistResult.error

  type RawUpcoming = {
    id: string; start_at: string; status: string; notes: string | null
    discount_code_id: string | null; discount_amount_pence: number | null
    loyalty_tier_id: string | null; loyalty_discount_amount_pence: number | null
    services: { name: string; duration_minutes: number; price_pence: number } | null
    barbers: { name: string } | null
    chairs: { label: string } | null
    shops: { slug: string } | null
  }

  const upcomingBookings: UpcomingBooking[] = ((upcomingResult.data ?? []) as unknown as RawUpcoming[]).map(b => {
    const pricePence = b.services?.price_pence ?? 0
    const discountAmount = b.discount_amount_pence ?? 0
    const loyaltyDiscount = b.loyalty_discount_amount_pence ?? 0
    const finalPricePence = discountAmount > 0
      ? pricePence - discountAmount
      : loyaltyDiscount > 0
        ? pricePence - loyaltyDiscount
        : pricePence
    return {
      id: b.id,
      date: formatDate(b.start_at),
      time: formatTime(b.start_at),
      status: b.status as 'pending' | 'accepted',
      notes: b.notes ?? null,
      service: {
        name: b.services?.name ?? '',
        durationMinutes: b.services?.duration_minutes ?? 0,
        pricePence,
      },
      finalPricePence,
      discountCodeId: b.discount_code_id ?? null,
      loyaltyTierId: b.loyalty_tier_id ?? null,
      loyaltyDiscountAmountPence: b.loyalty_discount_amount_pence ?? null,
      barberName: b.barbers?.name ?? '',
      chairLabel: b.chairs?.label ?? null,
      shopSlug: b.shops?.slug ?? null,
    }
  })

  const pastBookings: PastBooking[] = (pastResult.data ?? []).map(b => ({
    id: b.id,
    date: formatDate(b.start_at),
    time: formatTime(b.start_at),
    status: b.status as BookingStatus,
    service: { name: (b.services as unknown as { name: string } | null)?.name ?? '' },
    hasReview: Array.isArray(b.reviews) ? b.reviews.length > 0 : b.reviews !== null,
  }))

  const loyaltyLog: LoyaltyLogEntry[] = ((loyaltyLogResult.data ?? []) as unknown as RawLoyaltyLogRow[]).map(row => ({
    id: row.id,
    change: row.change,
    reason: row.reason,
    createdAt: formatShortDate(row.created_at),
    serviceName: row.bookings?.services?.name ?? null,
  }))

  const waitlistEntries: WaitlistEntry[] = ((waitlistResult.data ?? []) as unknown as RawWaitlistRow[]).map(row => ({
    id: row.id,
    requestedDate: formatWaitlistDate(row.requested_date),
    requestedDateRaw: row.requested_date,
    status: row.status as 'waiting' | 'notified',
    position: row.position,
    expiresAt: row.expires_at ? formatExpiresAt(row.expires_at) : null,
    serviceId: row.service_id,
    serviceName: row.services?.name ?? '',
    shopName: row.shops?.name ?? '',
    shopSlug: row.shops?.slug ?? null,
  }))

  return {
    upcomingBookings,
    pastBookings,
    loyaltyEnabled: loyaltyPrefsResult.data?.loyalty_enabled ?? false,
    loyaltyPoints,
    loyaltyLog,
    waitlistEntries,
  }
}

export const actions: Actions = {
  leaveWaitlist: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(401, { error: 'Not authenticated' })

    const admin = createSupabaseAdminClient()

    const { data: customer } = await admin
      .from('customers')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle()

    if (!customer) return fail(403, { error: 'Forbidden' })

    const formData = await request.formData()
    const entryId = String(formData.get('entryId') ?? '')
    if (!entryId) return fail(400, { error: 'Missing entry ID' })

    const { data: entry, error: fetchErr } = await admin
      .from('waitlist_entries')
      .select('id, customer_id')
      .eq('id', entryId)
      .single()

    if (fetchErr || !entry) return fail(404, { error: 'Waitlist entry not found' })
    if (entry.customer_id !== customer.id) return fail(403, { error: 'Forbidden' })

    const { error: updateErr } = await admin
      .from('waitlist_entries')
      .update({ status: 'closed', expires_at: new Date().toISOString() })
      .eq('id', entryId)

    if (updateErr) return fail(500, { error: 'Could not leave the waitlist. Please try again.' })

    return redirect(303, '/dashboard')
  },
}

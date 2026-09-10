import { fail, redirect } from '@sveltejs/kit'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { resolveCustomerRows, type CustomerRow } from '$lib/server/resolveCustomerIds'
import type { PageServerLoad, Actions } from './$types'

export type BookingStatus = 'pending' | 'accepted' | 'completed' | 'cancelled' | 'no_show' | 'rejected'

export type UpcomingBooking = {
  id: string
  date: string
  time: string
  startAtRaw: string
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
  shopName: string
  shopSlug: string | null
}

export type PastBooking = {
  id: string
  date: string
  time: string
  startAtRaw: string
  status: BookingStatus
  service: { name: string }
  hasReview: boolean
  shopName: string
}

export type LoyaltyLogEntry = {
  id: string
  change: number
  reason: string
  createdAt: string
  serviceName: string | null
}

export type ShopLoyalty = {
  shopId: string
  shopName: string
  points: number
  log: LoyaltyLogEntry[]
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

type RawUpcoming = {
  id: string; start_at: string; status: string; notes: string | null
  discount_code_id: string | null; discount_amount_pence: number | null
  loyalty_tier_id: string | null; loyalty_discount_amount_pence: number | null
  services: { name: string; duration_minutes: number; price_pence: number } | null
  barbers: { name: string } | null
  chairs: { label: string } | null
  shops: { slug: string } | null
}

type RawPast = {
  id: string; start_at: string; status: string
  services: { name: string } | null
  reviews: { id: string }[] | { id: string } | null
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

function mapUpcomingBooking(b: RawUpcoming, shopName: string): UpcomingBooking {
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
    startAtRaw: b.start_at,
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
    shopName,
    shopSlug: b.shops?.slug ?? null,
  }
}

function mapPastBooking(b: RawPast, shopName: string): PastBooking {
  return {
    id: b.id,
    date: formatDate(b.start_at),
    time: formatTime(b.start_at),
    startAtRaw: b.start_at,
    status: b.status as BookingStatus,
    service: { name: b.services?.name ?? '' },
    hasReview: Array.isArray(b.reviews) ? b.reviews.length > 0 : b.reviews !== null,
    shopName,
  }
}

function mapWaitlistEntry(row: RawWaitlistRow): WaitlistEntry {
  return {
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
  }
}

function mapLoyaltyLogEntry(row: RawLoyaltyLogRow): LoyaltyLogEntry {
  return {
    id: row.id,
    change: row.change,
    reason: row.reason,
    createdAt: formatShortDate(row.created_at),
    serviceName: row.bookings?.services?.name ?? null,
  }
}

const UPCOMING_SELECT = `
  id, start_at, status, notes,
  discount_code_id, discount_amount_pence,
  loyalty_tier_id, loyalty_discount_amount_pence,
  services ( name, duration_minutes, price_pence ),
  barbers ( name ),
  chairs ( label ),
  shops ( slug )
`

const PAST_SELECT = `
  id, start_at, status,
  services ( name ),
  reviews ( id )
`

// Fetches one shop's worth of dashboard data for a single customers row.
// Fanned out across every shop a person has a row at — see resolveCustomerRows.
async function fetchPerCustomerData(supabase: SupabaseClient, admin: SupabaseClient, row: CustomerRow, now: string) {
  const [upcoming, past, loyaltyLog, waitlist] = await Promise.all([
    supabase
      .from('bookings')
      .select(UPCOMING_SELECT)
      .eq('customer_id', row.id)
      .in('status', ['pending', 'accepted'])
      .gte('start_at', now)
      .order('start_at', { ascending: true }),

    supabase
      .from('bookings')
      .select(PAST_SELECT)
      .eq('customer_id', row.id)
      .or(`status.in.(completed,cancelled,no_show,rejected),and(status.in.(pending,accepted),start_at.lt.${now})`)
      .order('start_at', { ascending: false }),

    admin
      .from('loyalty_points_log')
      .select('id, change, reason, created_at, bookings ( services ( name ) )')
      .eq('customer_id', row.id)
      .order('created_at', { ascending: false })
      .limit(5),

    admin
      .from('waitlist_entries')
      .select('id, requested_date, status, notified_at, expires_at, position, service_id, services ( name ), shops ( name, slug )')
      .eq('customer_id', row.id)
      .in('status', ['waiting', 'notified'])
      .gte('requested_date', todayInLondon())
      .order('requested_date', { ascending: true }),
  ])

  return { shopId: row.shop_id, points: row.loyalty_points, upcoming, past, loyaltyLog, waitlist }
}

type PerCustomerData = Awaited<ReturnType<typeof fetchPerCustomerData>>

// Flattens every shop's per-customer results into the merged, sorted lists
// the dashboard actually renders, plus one loyalty card per shop that has
// loyalty enabled (points don't sum meaningfully across different shops).
function assembleDashboardData(
  perCustomer: PerCustomerData[],
  shopNameById: Map<string, string>,
  loyaltyEnabledByShop: Map<string, boolean>
) {
  const upcomingBookings: UpcomingBooking[] = []
  const pastBookings: PastBooking[] = []
  const waitlistEntries: WaitlistEntry[] = []
  const loyaltyByShop: ShopLoyalty[] = []

  for (const result of perCustomer) {
    if (result.upcoming.error) throw result.upcoming.error
    if (result.past.error) throw result.past.error
    if (result.waitlist.error) throw result.waitlist.error

    const shopName = shopNameById.get(result.shopId) ?? ''

    upcomingBookings.push(
      ...((result.upcoming.data ?? []) as unknown as RawUpcoming[]).map(b => mapUpcomingBooking(b, shopName))
    )
    pastBookings.push(
      ...((result.past.data ?? []) as unknown as RawPast[]).map(b => mapPastBooking(b, shopName))
    )
    waitlistEntries.push(
      ...((result.waitlist.data ?? []) as unknown as RawWaitlistRow[]).map(mapWaitlistEntry)
    )

    if (loyaltyEnabledByShop.get(result.shopId)) {
      loyaltyByShop.push({
        shopId: result.shopId,
        shopName,
        points: result.points,
        log: ((result.loyaltyLog.data ?? []) as unknown as RawLoyaltyLogRow[]).map(mapLoyaltyLogEntry),
      })
    }
  }

  upcomingBookings.sort((a, b) => a.startAtRaw.localeCompare(b.startAtRaw))
  pastBookings.sort((a, b) => b.startAtRaw.localeCompare(a.startAtRaw))
  waitlistEntries.sort((a, b) => a.requestedDateRaw.localeCompare(b.requestedDateRaw))

  return { upcomingBookings, pastBookings, waitlistEntries, loyaltyByShop }
}

function emptyDashboardData() {
  return {
    upcomingBookings: [] as UpcomingBooking[],
    pastBookings: [] as PastBooking[],
    loyaltyByShop: [] as ShopLoyalty[],
    waitlistEntries: [] as WaitlistEntry[],
    hasMultipleShops: false,
  }
}

export const load: PageServerLoad = async ({ locals, parent }) => {
  await parent()

  const { user } = await locals.safeGetSession()
  if (!user) return redirect(303, '/login')

  const admin = createSupabaseAdminClient()
  const customerRows = await resolveCustomerRows(admin, user.id, user.email)

  if (customerRows.length === 0) return emptyDashboardData()

  const shopIds = [...new Set(customerRows.map(r => r.shop_id))]
  const now = new Date().toISOString()

  const [shopsResult, prefsResult, perCustomer] = await Promise.all([
    admin.from('shops').select('id, name').in('id', shopIds),
    admin.from('shop_preferences').select('shop_id, loyalty_enabled').in('shop_id', shopIds),
    Promise.all(customerRows.map(row => fetchPerCustomerData(locals.supabase, admin, row, now))),
  ])

  const shopNameById = new Map((shopsResult.data ?? []).map(s => [s.id, s.name as string]))
  const loyaltyEnabledByShop = new Map((prefsResult.data ?? []).map(p => [p.shop_id, p.loyalty_enabled as boolean]))

  return {
    ...assembleDashboardData(perCustomer, shopNameById, loyaltyEnabledByShop),
    hasMultipleShops: shopIds.length > 1,
  }
}

export const actions: Actions = {
  leaveWaitlist: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(401, { error: 'Not authenticated' })

    const admin = createSupabaseAdminClient()
    const customerRows = await resolveCustomerRows(admin, user.id, user.email)
    if (customerRows.length === 0) return fail(403, { error: 'Forbidden' })

    const formData = await request.formData()
    const entryId = String(formData.get('entryId') ?? '')
    if (!entryId) return fail(400, { error: 'Missing entry ID' })

    const { data: entry, error: fetchErr } = await admin
      .from('waitlist_entries')
      .select('id, customer_id')
      .eq('id', entryId)
      .single()

    if (fetchErr || !entry) return fail(404, { error: 'Waitlist entry not found' })
    if (!customerRows.some(row => row.id === entry.customer_id)) return fail(403, { error: 'Forbidden' })

    const { error: updateErr } = await admin
      .from('waitlist_entries')
      .update({ status: 'closed', expires_at: new Date().toISOString() })
      .eq('id', entryId)

    if (updateErr) return fail(500, { error: 'Could not leave the waitlist. Please try again.' })

    return redirect(303, '/dashboard')
  },
}

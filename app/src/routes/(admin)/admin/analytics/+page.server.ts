import { error } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import type { PageServerLoad } from './$types'

type RangeKey = 'last7' | 'last30' | 'last90' | 'all' | 'custom'

const VALID_RANGES: RangeKey[] = ['last7', 'last30', 'last90', 'all', 'custom']

function todayInLondon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

function londonOffset(dateStr: string): string {
  const probe = new Date(`${dateStr}T12:00:00Z`)
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/London',
    timeZoneName: 'shortOffset',
  }).formatToParts(probe).find(p => p.type === 'timeZoneName')?.value ?? 'GMT'
  const match = part.match(/GMT([+-])(\d+)/)
  return match ? `${match[1]}${match[2].padStart(2, '0')}:00` : '+00:00'
}

function londonDateBound(dateStr: string, endOfDay: boolean): Date {
  const time = endOfDay ? 'T23:59:59' : 'T00:00:00'
  return new Date(`${dateStr}${time}${londonOffset(dateStr)}`)
}

function shiftLondonDate(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setDate(d.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d)
}

function resolveRange(
  range: RangeKey,
  fromParam: string | null,
  toParam: string | null,
): { rangeStart: Date; rangeEnd: Date; activeRange: RangeKey } {
  const today = todayInLondon()
  const rangeEnd = londonDateBound(today, true)

  if (range === 'all') {
    return { rangeStart: new Date('1970-01-01T00:00:00Z'), rangeEnd, activeRange: 'all' }
  }

  if (range === 'custom') {
    const dateRe = /^\d{4}-\d{2}-\d{2}$/
    if (fromParam && toParam && dateRe.test(fromParam) && dateRe.test(toParam)) {
      const start = londonDateBound(fromParam, false)
      const end = londonDateBound(toParam, true)
      if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
        return { rangeStart: start, rangeEnd: end, activeRange: 'custom' }
      }
    }
    return {
      rangeStart: londonDateBound(shiftLondonDate(today, -30), false),
      rangeEnd,
      activeRange: 'last30',
    }
  }

  const daysMap = { last7: 7, last30: 30, last90: 90 } as const
  const days = daysMap[range as keyof typeof daysMap] ?? 30
  return {
    rangeStart: londonDateBound(shiftLondonDate(today, -days), false),
    rangeEnd,
    activeRange: range,
  }
}

export const load: PageServerLoad = async ({ parent, url }) => {
  const { role } = await parent()
  const shopId = role.shop_id
  const admin = createSupabaseAdminClient()

  const rangeParam = url.searchParams.get('range') ?? 'last30'
  const requestedRange = VALID_RANGES.includes(rangeParam as RangeKey) ? (rangeParam as RangeKey) : 'last30'
  const { rangeStart, rangeEnd, activeRange } = resolveRange(
    requestedRange,
    url.searchParams.get('from'),
    url.searchParams.get('to'),
  )
  const startISO = rangeStart.toISOString()
  const endISO = rangeEnd.toISOString()

  const [bookingsResult, priorResult, prefsResult, loyaltyResult] = await Promise.all([
    admin
      .from('bookings')
      .select('service_id, status, start_at, customer_id, discount_amount_pence, loyalty_discount_amount_pence, services(name, price_pence)')
      .eq('shop_id', shopId)
      .gte('start_at', startISO)
      .lte('start_at', endISO)
      .order('start_at'),
    admin
      .from('bookings')
      .select('customer_id')
      .eq('shop_id', shopId)
      .lt('start_at', startISO),
    admin
      .from('shop_preferences')
      .select('loyalty_enabled')
      .eq('shop_id', shopId)
      .single(),
    admin
      .from('loyalty_points_log')
      .select('change, reason')
      .eq('shop_id', shopId)
      .gte('created_at', startISO)
      .lte('created_at', endISO),
  ])

  if (bookingsResult.error) error(500, bookingsResult.error.message)
  if (priorResult.error) error(500, priorResult.error.message)
  if (prefsResult.error) error(500, prefsResult.error.message)

  const loyaltyEnabled = prefsResult.data?.loyalty_enabled ?? false

  type BookingRow = {
    service_id: string
    status: string
    start_at: string
    customer_id: string
    discount_amount_pence: number | null
    loyalty_discount_amount_pence: number | null
    services: { name: string; price_pence: number } | null
  }
  const bookings = (bookingsResult.data ?? []) as unknown as BookingRow[]

  const finalPrice = (b: BookingRow) =>
    (b.services?.price_pence ?? 0) - (b.discount_amount_pence ?? 0) - (b.loyalty_discount_amount_pence ?? 0)

  // --- Summary ---
  const total     = bookings.length
  const completed = bookings.filter(b => b.status === 'completed').length
  const no_shows  = bookings.filter(b => b.status === 'no_show').length
  const cancelled = bookings.filter(b => b.status === 'cancelled' || b.status === 'rejected').length
  const no_show_rate = total > 0 ? parseFloat(((no_shows / total) * 100).toFixed(1)) : 0

  // --- Revenue ---
  const completedBookings  = bookings.filter(b => b.status === 'completed')
  const total_revenue_pence = completedBookings.reduce((sum, b) => sum + finalPrice(b), 0)
  const avg_booking_value_pence = completedBookings.length > 0
    ? total_revenue_pence / completedBookings.length
    : 0

  // --- Popular services ---
  const serviceMap = new Map<string, { name: string; booking_count: number; completed_count: number }>()
  for (const b of bookings) {
    const name = b.services?.name
    if (!name) continue
    if (!serviceMap.has(b.service_id)) serviceMap.set(b.service_id, { name, booking_count: 0, completed_count: 0 })
    const s = serviceMap.get(b.service_id)!
    s.booking_count++
    if (b.status === 'completed') s.completed_count++
  }
  const popularServices = [...serviceMap.values()]
    .sort((a, b) => b.booking_count - a.booking_count)
    .slice(0, 6)

  // --- Bookings over time ---
  const dayMap = new Map<string, { day: string; total: number; completed: number; revenue_pence: number }>()
  for (const b of bookings) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(b.start_at))
    if (!dayMap.has(day)) dayMap.set(day, { day, total: 0, completed: 0, revenue_pence: 0 })
    const d = dayMap.get(day)!
    d.total++
    if (b.status === 'completed') {
      d.completed++
      d.revenue_pence += finalPrice(b)
    }
  }
  const bookingsOverTime = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day))

  // --- Retention ---
  const priorIds   = new Set((priorResult.data ?? []).map(r => r.customer_id))
  const inRangeIds = new Set(bookings.map(b => b.customer_id))
  let new_customers = 0
  let returning_customers = 0
  for (const id of inRangeIds) {
    if (priorIds.has(id)) returning_customers++
    else new_customers++
  }

  // --- Loyalty ---
  let loyalty: { points_issued: number; points_redeemed: number } | null = null
  if (loyaltyEnabled) {
    if (loyaltyResult.error) error(500, loyaltyResult.error.message)
    const rows = loyaltyResult.data ?? []
    const points_issued   = rows.filter(r => r.reason === 'booking_completed').reduce((sum, r) => sum + r.change, 0)
    const points_redeemed = Math.abs(rows.filter(r => r.reason === 'redeemed').reduce((sum, r) => sum + r.change, 0))
    loyalty = { points_issued, points_redeemed }
  }

  return {
    range: activeRange,
    from: startISO,
    to: endISO,
    summary: { total, completed, no_shows, cancelled, no_show_rate },
    revenue: { total_revenue_pence, avg_booking_value_pence },
    popularServices,
    bookingsOverTime,
    retention: { new_customers, returning_customers },
    loyalty,
    loyaltyEnabled,
  }
}

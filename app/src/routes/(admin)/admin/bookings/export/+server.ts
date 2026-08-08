import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import type { RequestHandler } from './$types'

const TIMEZONE = 'Europe/London'
const VALID_STATUSES = ['pending', 'accepted', 'rejected', 'cancelled', 'completed', 'no_show']

function londonDateBound(dateStr: string, endOfDay: boolean): string {
  const probe = new Date(`${dateStr}T12:00:00Z`)
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    timeZoneName: 'shortOffset',
  }).formatToParts(probe).find(p => p.type === 'timeZoneName')?.value ?? 'GMT'
  const match = part.match(/GMT([+-])(\d+)/)
  const offset = match ? `${match[1]}${match[2].padStart(2, '0')}:00` : '+00:00'
  const time = endOfDay ? 'T23:59:59' : 'T00:00:00'
  return new Date(`${dateStr}${time}${offset}`).toISOString()
}

function fmtDate(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(iso))
}

function fmtTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso))
}

function fmtDatetime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso))
}

function csvCell(value: string | null | undefined): string {
  const str = value ?? ''
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function penceStr(amount: number): string {
  return `£${(amount / 100).toFixed(2)}`
}

type JoinedBooking = {
  id: string
  start_at: string
  end_at: string
  status: string
  notes: string | null
  created_at: string
  discount_code_id: string | null
  discount_amount_pence: number | null
  loyalty_discount_amount_pence: number | null
  customers: { first_name: string; last_name: string; email: string; phone: string | null } | null
  services: { name: string; price_pence: number } | null
  barbers: { name: string } | null
}

const CSV_HEADERS = [
  'ID', 'Date', 'Start Time', 'End Time',
  'First Name', 'Last Name', 'Email', 'Phone',
  'Service', 'Service Price', 'Barber', 'Status',
  'Discount Code', 'Discount Amount', 'Loyalty Discount', 'Final Price',
  'Notes', 'Created At',
]

export const GET: RequestHandler = async ({ url, locals }) => {
  const { user } = await locals.safeGetSession()
  if (!user) return new Response('Forbidden', { status: 403 })

  const role = await getRole(locals.supabase, user.id)
  if (!role || role.role !== 'owner') return new Response('Forbidden', { status: 403 })

  const shopId = role.shop_id
  const admin = createSupabaseAdminClient()

  const statusParam = url.searchParams.get('status')
  const fromParam   = url.searchParams.get('from')
  const toParam     = url.searchParams.get('to')

  const validStatus = statusParam && statusParam !== 'all' && VALID_STATUSES.includes(statusParam)
    ? statusParam
    : null

  const dateRe = /^\d{4}-\d{2}-\d{2}$/
  const validFrom = fromParam && dateRe.test(fromParam) ? fromParam : null
  const validTo   = toParam   && dateRe.test(toParam)   ? toParam   : null

  let query = admin
    .from('bookings')
    .select(`
      id, start_at, end_at, status, notes, created_at,
      discount_code_id, discount_amount_pence,
      loyalty_discount_amount_pence,
      customers ( first_name, last_name, email, phone ),
      services ( name, price_pence ),
      barbers ( name )
    `)
    .eq('shop_id', shopId)

  if (validStatus) query = query.eq('status', validStatus)
  if (validFrom)   query = query.gte('start_at', londonDateBound(validFrom, false))
  if (validTo)     query = query.lte('start_at', londonDateBound(validTo, true))

  const { data, error } = await query.order('start_at', { ascending: true })
  if (error) return new Response('Internal Server Error', { status: 500 })

  const bookings = (data ?? []) as unknown as JoinedBooking[]

  const rows: string[] = [CSV_HEADERS.join(',')]

  for (const b of bookings) {
    const pricePence     = b.services?.price_pence ?? 0
    const discountAmount = b.discount_amount_pence ?? 0
    const loyaltyAmount  = b.loyalty_discount_amount_pence ?? 0
    const finalPence     = discountAmount > 0
      ? pricePence - discountAmount
      : loyaltyAmount > 0
        ? pricePence - loyaltyAmount
        : pricePence

    rows.push([
      csvCell(b.id),
      csvCell(fmtDate(b.start_at)),
      csvCell(fmtTime(b.start_at)),
      csvCell(fmtTime(b.end_at)),
      csvCell(b.customers?.first_name),
      csvCell(b.customers?.last_name),
      csvCell(b.customers?.email),
      csvCell(b.customers?.phone),
      csvCell(b.services?.name),
      csvCell(penceStr(pricePence)),
      csvCell(b.barbers?.name),
      csvCell(b.status),
      csvCell(b.discount_code_id ? 'Yes' : ''),
      csvCell(discountAmount > 0 ? penceStr(discountAmount) : ''),
      csvCell(loyaltyAmount  > 0 ? penceStr(loyaltyAmount)  : ''),
      csvCell(penceStr(finalPence)),
      csvCell(b.notes),
      csvCell(fmtDatetime(b.created_at)),
    ].join(','))
  }

  const csv = rows.join('\r\n')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date())

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="bookings-${today}.csv"`,
    },
  })
}

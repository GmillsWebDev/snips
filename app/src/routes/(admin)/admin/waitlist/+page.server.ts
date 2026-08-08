import { error, fail } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import type { PageServerLoad, Actions } from './$types'

export type WaitlistEntryStatus = 'waiting' | 'notified' | 'booked' | 'expired' | 'closed'

export type WaitlistEntry = {
  id: string
  requestedDate: string
  status: WaitlistEntryStatus
  position: number
  notifiedAt: string | null
  expiresAt: string | null
  createdAt: string
  customerName: string
  customerEmail: string
  serviceName: string
}

type RawEntryRow = {
  id: string
  requested_date: string
  status: string
  position: number
  notified_at: string | null
  expires_at: string | null
  created_at: string
  customers: { first_name: string; last_name: string; email: string } | null
  services: { name: string } | null
}

function todayInLondon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

function shiftLondonDate(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setDate(d.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d)
}

function isValidDateStr(s: string | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
}

async function getAuthenticatedRole(locals: App.Locals) {
  const { user } = await locals.safeGetSession()
  if (!user) return null
  return getRole(locals.supabase, user.id)
}

export type WaitlistTab = 'upcoming' | 'past'

export const load: PageServerLoad = async ({ parent, url }) => {
  const { role } = await parent()
  const shopId = role.shop_id

  const admin = createSupabaseAdminClient()
  const today = todayInLondon()
  const cutoffDate = shiftLondonDate(today, -7)
  const yesterday = shiftLondonDate(today, -1)

  const tab: WaitlistTab = url.searchParams.get('tab') === 'past' ? 'past' : 'upcoming'

  // Absolute bounds for the active tab — "upcoming" has no ceiling, "past" is
  // capped at yesterday and floored 7 days back so old closed/expired entries
  // don't accumulate forever.
  const tabFloor = tab === 'past' ? cutoffDate : today
  const tabCeiling = tab === 'past' ? yesterday : null

  const fromParam = url.searchParams.get('from')
  const toParam = url.searchParams.get('to')

  const from = isValidDateStr(fromParam) && fromParam >= tabFloor && (tabCeiling === null || fromParam <= tabCeiling)
    ? fromParam
    : null

  const to = isValidDateStr(toParam) && toParam >= tabFloor && (tabCeiling === null || toParam <= tabCeiling) && (!from || toParam >= from)
    ? toParam
    : null

  const effectiveFrom = from ?? tabFloor
  const effectiveTo = to ?? tabCeiling

  const [prefsResult, entriesResult] = await Promise.all([
    admin
      .from('shop_preferences')
      .select('waitlist_enabled')
      .eq('shop_id', shopId)
      .single(),

    (() => {
      let query = admin
        .from('waitlist_entries')
        .select(`
          id,
          requested_date,
          status,
          position,
          notified_at,
          expires_at,
          created_at,
          customers ( first_name, last_name, email ),
          services ( name )
        `)
        .eq('shop_id', shopId)
        .gte('requested_date', effectiveFrom)

      if (effectiveTo) query = query.lte('requested_date', effectiveTo)

      return query
        .order('requested_date', { ascending: true })
        .order('position', { ascending: true })
    })(),
  ])

  if (entriesResult.error) error(500, entriesResult.error.message)

  const entries: WaitlistEntry[] = ((entriesResult.data ?? []) as unknown as RawEntryRow[]).map(row => ({
    id: row.id,
    requestedDate: row.requested_date,
    status: row.status as WaitlistEntryStatus,
    position: row.position,
    notifiedAt: row.notified_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    customerName: `${row.customers?.first_name ?? ''} ${row.customers?.last_name ?? ''}`.trim(),
    customerEmail: row.customers?.email ?? '',
    serviceName: row.services?.name ?? '',
  }))

  return {
    entries,
    waitlistEnabled: prefsResult.data?.waitlist_enabled ?? false,
    tab,
    from,
    to,
    tabBounds: { floor: tabFloor, ceiling: tabCeiling },
  }
}

export const actions: Actions = {
  closeEntry: async ({ request, locals }) => {
    const role = await getAuthenticatedRole(locals)
    if (!role) return fail(403, { message: 'Not authorized' })

    const formData = await request.formData()
    const entryId = String(formData.get('entryId') ?? '')
    if (!entryId) return fail(400, { message: 'Missing entry ID' })

    const admin = createSupabaseAdminClient()

    const { data: entry, error: fetchErr } = await admin
      .from('waitlist_entries')
      .select('id, shop_id')
      .eq('id', entryId)
      .maybeSingle()

    if (fetchErr || !entry) return fail(404, { message: 'Waitlist entry not found.' })
    if (entry.shop_id !== role.shop_id) return fail(403, { message: 'Forbidden' })

    const { error: updateErr } = await admin
      .from('waitlist_entries')
      .update({ status: 'closed', expires_at: new Date().toISOString() })
      .eq('id', entryId)
      .eq('shop_id', role.shop_id)

    if (updateErr) return fail(400, { message: 'Could not close this entry. Please try again.' })

    return { success: true }
  },
}

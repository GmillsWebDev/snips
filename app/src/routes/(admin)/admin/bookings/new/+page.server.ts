import { error, fail, redirect } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import { resolveCustomer } from '$lib/server/resolveCustomer'
import { createManualBooking } from '$lib/server/createManualBooking'
import { getDayAgenda, type AgendaEntry } from '$lib/server/getDayAgenda'
import { londonDateTimeToIso } from '$lib/utils/london'
import type { PageServerLoad, Actions } from './$types'

export type ServiceOption = {
  id: string
  name: string
  durationMinutes: number
  pricePence: number
}

function todayInLondon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

export const load: PageServerLoad = async ({ parent, url }) => {
  const { role } = await parent()
  const shopId = role.shop_id
  const admin = createSupabaseAdminClient()

  const dateParam = url.searchParams.get('date')
  const agendaDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayInLondon()

  const [servicesResult, barberResult] = await Promise.all([
    admin
      .from('services')
      .select('id, name, duration_minutes, price_pence')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .eq('is_deleted', false)
      .order('display_order'),
    admin
      .from('barbers')
      .select('id')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .limit(1)
      .single(),
  ])

  if (servicesResult.error) error(500, servicesResult.error.message)
  if (barberResult.error) error(500, 'No barber available for this shop.')

  const barberId = barberResult.data.id

  const agenda: AgendaEntry[] = await getDayAgenda(admin, barberId, agendaDate)

  const services: ServiceOption[] = (servicesResult.data ?? []).map(s => ({
    id: s.id,
    name: s.name,
    durationMinutes: s.duration_minutes,
    pricePence: s.price_pence,
  }))

  return { services, barberId, agendaDate, agenda }
}

export const actions: Actions = {
  create: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { error: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { error: 'Not authorized' })

    const shopId = role.shop_id
    const admin = createSupabaseAdminClient()
    const formData = await request.formData()

    const customerMode = formData.get('customerMode') as string | null
    const serviceId = formData.get('serviceId') as string | null
    const date = formData.get('date') as string | null
    const time = formData.get('time') as string | null
    const statusInput = formData.get('status') as string | null
    const sendNotification = formData.get('sendNotification') === 'on'
    const notes = (formData.get('notes') as string | null)?.trim() || null
    const internalNotes = (formData.get('internalNotes') as string | null)?.trim() || null

    if (!serviceId || !date || !time) return fail(400, { error: 'Service, date, and time are required.' })
    if (statusInput !== 'accepted' && statusInput !== 'completed') {
      return fail(400, { error: 'Invalid status.' })
    }
    const finalStatus = statusInput

    let customerId: string

    if (customerMode === 'existing') {
      const existingId = formData.get('customerId') as string | null
      if (!existingId) return fail(400, { error: 'Select a customer.' })

      const { data: customerRow, error: customerErr } = await admin
        .from('customers')
        .select('id')
        .eq('id', existingId)
        .eq('shop_id', shopId)
        .maybeSingle()

      if (customerErr || !customerRow) return fail(400, { error: 'Customer not found.' })
      customerId = customerRow.id
    } else {
      const firstName = (formData.get('firstName') as string | null)?.trim()
      const lastName = (formData.get('lastName') as string | null)?.trim()
      const email = (formData.get('email') as string | null)?.trim()
      const phone = (formData.get('phone') as string | null)?.trim()

      if (!firstName || !lastName || !email || !phone) {
        return fail(400, { error: 'First name, last name, email, and phone are required for a new customer.' })
      }

      const resolvedId = await resolveCustomer(admin, {
        shopId,
        email,
        firstName,
        lastName,
        phone,
        isGuest: true,
        userId: null,
      })
      if (!resolvedId) return fail(500, { error: 'Could not save customer details. Please try again.' })
      customerId = resolvedId
    }

    const [{ data: service, error: serviceErr }, { data: barber, error: barberErr }] = await Promise.all([
      admin
        .from('services')
        .select('duration_minutes')
        .eq('id', serviceId)
        .eq('shop_id', shopId)
        .eq('is_active', true)
        .single(),
      admin
        .from('barbers')
        .select('id')
        .eq('shop_id', shopId)
        .eq('is_active', true)
        .limit(1)
        .single(),
    ])

    if (serviceErr || !service) return fail(400, { error: 'Service not found.' })
    if (barberErr || !barber) return fail(400, { error: 'No barber available for this shop.' })

    const startAt = londonDateTimeToIso(date, time)
    const endAt = new Date(new Date(startAt).getTime() + service.duration_minutes * 60_000).toISOString()

    const result = await createManualBooking(admin, {
      shopId,
      customerId,
      barberId: barber.id,
      serviceId,
      startAt,
      endAt,
      notes,
      internalNotes,
      finalStatus,
      sendNotification,
    })

    if ('conflict' in result) {
      return fail(409, { error: 'That time conflicts with an existing booking for this barber.' })
    }
    if ('error' in result) {
      return fail(500, { error: result.error })
    }

    return redirect(303, `/admin/bookings/${result.bookingId}`)
  },
}

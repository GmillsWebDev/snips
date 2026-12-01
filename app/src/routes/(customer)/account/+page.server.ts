import { redirect, fail } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { resolveCustomerRows } from '$lib/server/resolveCustomerIds'
import type { PageServerLoad, Actions } from './$types'
import { normalisePostcode, isValidUkPostcode } from '$lib/utils/postcode'
import { postcodeExistsOrUnknown } from '$lib/server/postcodeLookup'

export type NotificationPrefs = {
  emailConfirmations: boolean
  emailReminders: boolean
  whatsappConfirmations: boolean
  whatsappReminders: boolean
  smsConfirmations: boolean
  smsReminders: boolean
}

export type CustomerProfile = {
  firstName: string
  lastName: string
  phone: string
  notificationPrefs: NotificationPrefs
}

export type HomeAddress = {
  addressLine1: string
  addressLine2: string
  townCity: string
  postcode: string
}

const DEFAULT_PREFS: NotificationPrefs = {
  emailConfirmations: true,
  emailReminders: true,
  whatsappConfirmations: false,
  whatsappReminders: false,
  smsConfirmations: false,
  smsReminders: false,
}

const CUSTOMER_SELECT = `
  id,
  first_name,
  last_name,
  phone,
  customer_notification_preferences (
    email_confirmations,
    email_reminders,
    whatsapp_confirmations,
    whatsapp_reminders,
    sms_confirmations,
    sms_reminders
  )
`

// A person can have one `customers` row per shop they've used (see
// resolveCustomerRows). Profile fields (name/phone) are the same person
// regardless of shop, so updates propagate to every row; the account page
// only ever displays one canonical profile, sourced from the first row.
export const load: PageServerLoad = async ({ locals }) => {
  const { user } = await locals.safeGetSession()
  if (!user) return redirect(303, '/login')

  const admin = createSupabaseAdminClient()
  const customerRows = await resolveCustomerRows(admin, user.id, user.email)

  if (customerRows.length === 0) return redirect(303, '/dashboard')

  const [{ data: customers, error: customerErr }, { data: profile }] = await Promise.all([
    admin
      .from('customers')
      .select(CUSTOMER_SELECT)
      .in('id', customerRows.map(row => row.id)),
    admin
      .from('customer_profiles')
      .select('address_line1, address_line2, town_city, postcode')
      .eq('user_id', user.id)
      .maybeSingle(),
  ])

  if (customerErr || !customers || customers.length === 0) return redirect(303, '/dashboard')

  const customer = customers[0]
  const prefs = Array.isArray(customer.customer_notification_preferences)
    ? customer.customer_notification_preferences[0]
    : customer.customer_notification_preferences

  return {
    customer: {
      firstName: customer.first_name ?? '',
      lastName: customer.last_name ?? '',
      phone: customer.phone ?? '',
      notificationPrefs: prefs
        ? {
            emailConfirmations: prefs.email_confirmations,
            emailReminders: prefs.email_reminders,
            whatsappConfirmations: prefs.whatsapp_confirmations,
            whatsappReminders: prefs.whatsapp_reminders,
            smsConfirmations: prefs.sms_confirmations,
            smsReminders: prefs.sms_reminders,
          }
        : DEFAULT_PREFS,
    } satisfies CustomerProfile,
    email: user.email ?? '',
    // Empty fields, not a missing section, when this account pre-dates
    // customer_profiles (registered before 2026-09-20) — updateAddress
    // upserts, so filling this in creates the row on save. date_of_birth/
    // phone are nullable precisely to allow that (see the migration).
    address: {
      addressLine1: profile?.address_line1 ?? '',
      addressLine2: profile?.address_line2 ?? '',
      townCity: profile?.town_city ?? '',
      postcode: profile?.postcode ?? '',
    } satisfies HomeAddress,
  }
}

export const actions: Actions = {
  updateProfile: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { profileError: 'Not authenticated' })

    const form = await request.formData()
    const firstName = (form.get('first_name') as string | null)?.trim() ?? ''
    const lastName  = (form.get('last_name')  as string | null)?.trim() ?? ''
    const phone     = (form.get('phone')       as string | null)?.trim() ?? ''

    if (!firstName) return fail(400, { profileError: 'First name is required', firstName, lastName, phone })
    if (!lastName)  return fail(400, { profileError: 'Last name is required',  firstName, lastName, phone })

    // Matches every customers row for this user (one per shop) — updating by
    // user_id alone, with no .single()/.maybeSingle(), already applies to all.
    const { error: updateErr } = await locals.supabase
      .from('customers')
      .update({ first_name: firstName, last_name: lastName, phone: phone || null })
      .eq('user_id', user.id)

    if (updateErr) return fail(500, { profileError: 'Failed to save changes. Please try again.' })

    return { profileSuccess: true }
  },

  updateAddress: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { addressError: 'Not authenticated' })

    const form = await request.formData()
    const address_line1 = (form.get('address_line1') as string | null)?.trim() ?? ''
    const address_line2 = (form.get('address_line2') as string | null)?.trim() || null
    const town_city     = (form.get('town_city')     as string | null)?.trim() ?? ''
    const postcode      = normalisePostcode((form.get('postcode') as string | null) ?? '')

    if (!address_line1) return fail(400, { addressError: 'Address line 1 is required', address_line1, address_line2, town_city, postcode })
    if (!town_city)     return fail(400, { addressError: 'Town / City is required', address_line1, address_line2, town_city, postcode })
    if (!postcode)      return fail(400, { addressError: 'Postcode is required', address_line1, address_line2, town_city, postcode })
    if (!isValidUkPostcode(postcode)) {
      const postcodeError = 'Enter a full UK postcode, e.g. SW1A 1AA'
      return fail(400, { addressError: postcodeError, postcodeError, address_line1, address_line2, town_city, postcode })
    }
    if (!(await postcodeExistsOrUnknown(postcode))) {
      const postcodeError = "We couldn't find that postcode — please check it"
      return fail(400, { addressError: postcodeError, postcodeError, address_line1, address_line2, town_city, postcode })
    }

    // Upsert — accounts that pre-date customer_profiles have no row yet, and
    // date_of_birth/phone are nullable specifically so this can create one
    // with just an address, rather than being permanently locked out of it.
    const { error: upsertErr } = await locals.supabase
      .from('customer_profiles')
      .upsert({ user_id: user.id, address_line1, address_line2, town_city, postcode }, { onConflict: 'user_id' })

    if (upsertErr) return fail(500, { addressError: 'Failed to save changes. Please try again.' })

    return { addressSuccess: true }
  },

  // Clears the address but keeps the row — date_of_birth/phone live on it too.
  removeAddress: async ({ locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { addressError: 'Not authenticated' })

    const { error: clearErr } = await locals.supabase
      .from('customer_profiles')
      .update({ address_line1: null, address_line2: null, town_city: null, postcode: null })
      .eq('user_id', user.id)

    if (clearErr) return fail(500, { addressError: 'Failed to remove your address. Please try again.' })

    return { addressRemoved: true }
  },

  updateNotifications: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { notifError: 'Not authenticated' })

    const { data: customers, error: customerErr } = await locals.supabase
      .from('customers')
      .select('id')
      .eq('user_id', user.id)

    if (customerErr || !customers || customers.length === 0) return fail(403, { notifError: 'Customer not found' })

    const form = await request.formData()
    const prefs = {
      email_confirmations:    form.has('email_confirmations'),
      email_reminders:        form.has('email_reminders'),
      whatsapp_confirmations: form.has('whatsapp_confirmations'),
      whatsapp_reminders:     form.has('whatsapp_reminders'),
      sms_confirmations:      form.has('sms_confirmations'),
      sms_reminders:          form.has('sms_reminders'),
      updated_at:             new Date().toISOString(),
    }

    const { error: upsertErr } = await locals.supabase
      .from('customer_notification_preferences')
      .upsert(customers.map(c => ({ customer_id: c.id, ...prefs })), { onConflict: 'customer_id' })

    if (upsertErr) return fail(500, { notifError: 'Failed to save preferences. Please try again.' })

    return { notifSuccess: true }
  },
}

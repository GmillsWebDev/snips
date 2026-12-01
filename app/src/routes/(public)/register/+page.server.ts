
import { redirect, fail } from '@sveltejs/kit'
import { verifyTurnstile } from '$lib/server/verifyTurnstile'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import type { Actions, PageServerLoad } from './$types'
import { normalisePostcode, isValidUkPostcode } from '$lib/utils/postcode'
import { postcodeExistsOrUnknown } from '$lib/server/postcodeLookup'

const MINIMUM_REGISTRATION_AGE = 16

function calculateAge(dob: Date, today: Date): number {
  let age = today.getFullYear() - dob.getFullYear()
  const hasHadBirthdayThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate())
  if (!hasHadBirthdayThisYear) age--
  return age
}

// Load function to check if user is already authenticated
export const load: PageServerLoad = async ({ locals, url }) => {
  // Get the current user session (if any)
  const { user } = await locals.safeGetSession()
  // If user is logged in, redirect to dashboard
  if (user) return redirect(303, '/dashboard')
  // Otherwise, render the registration page
  return { expired: url.searchParams.get('expired') === '1' }
}

// Actions for handling registration form submission
export const actions: Actions = {
  default: async ({ request, locals, url }) => {
    // Parse form data from the request
    const form = await request.formData()
    const first_name = form.get('first_name') as string
    const last_name = form.get('last_name') as string
    const email = form.get('email') as string
    const phone = form.get('phone') as string
    const password = form.get('password') as string
    const confirm = form.get('confirm') as string
    const date_of_birth = form.get('date_of_birth') as string
    const address_line1 = ((form.get('address_line1') as string | null) ?? '').trim()
    const address_line2 = ((form.get('address_line2') as string | null) ?? '').trim() || null
    const town_city = ((form.get('town_city') as string | null) ?? '').trim()
    const postcode = normalisePostcode((form.get('postcode') as string | null) ?? '')

    if (
      !first_name ||
      !last_name ||
      !email ||
      !phone ||
      !password ||
      !date_of_birth ||
      !address_line1 ||
      !town_city ||
      !postcode
    ) {
      return fail(400, { error: 'All fields are required' })
    }

    if (!isValidUkPostcode(postcode)) {
      return fail(400, { error: 'Please enter a full UK postcode, e.g. SW1A 1AA' })
    }

    if (!(await postcodeExistsOrUnknown(postcode))) {
      return fail(400, { error: "We couldn't find that postcode — please check it" })
    }

    const dob = new Date(date_of_birth)
    const today = new Date()
    if (Number.isNaN(dob.getTime()) || dob > today) {
      return fail(400, { error: 'Please enter a valid date of birth' })
    }

    if (calculateAge(dob, today) < MINIMUM_REGISTRATION_AGE) {
      return fail(400, { error: `You must be at least ${MINIMUM_REGISTRATION_AGE} years old to register` })
    }

    // Check if passwords match
    if (password !== confirm) {
      return fail(400, { error: 'Passwords do not match' })
    }

    // Enforce minimum password length
    if (password.length < 10) {
      return fail(400, { error: 'Password must be at least 10 characters' })
    }

    const turnstileToken = form.get('cf-turnstile-response') as string | null
    if (!(await verifyTurnstile(turnstileToken))) {
      return fail(400, { error: 'Verification failed. Please try again.' })
    }

    // Attempt to register the user with Supabase
    const { data, error } = await locals.supabase.auth.signUp({
      email,
      password,
      options: {
        data: { first_name, last_name }, // Store name in user metadata
        emailRedirectTo: `${url.origin}/auth/callback`
      }
    })

    // Handle registration errors
    if (error) {
      return fail(400, { error: error.message })
    }

    // customer_profiles is RLS-scoped to auth.uid(), but signUp() doesn't
    // establish a session until the email is confirmed — insert via the
    // admin client rather than locals.supabase.
    if (data.user) {
      const admin = createSupabaseAdminClient()
      const { error: profileError } = await admin.from('customer_profiles').insert({
        user_id: data.user.id,
        phone,
        date_of_birth,
        address_line1,
        address_line2,
        town_city,
        postcode
      })
      if (profileError) throw profileError
    }

    // Registration successful, redirect to confirmation page
    return redirect(303, '/register/confirm')
  }
}
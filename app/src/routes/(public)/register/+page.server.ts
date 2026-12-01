
import { redirect, fail } from '@sveltejs/kit'
import { captureException } from '@sentry/sveltekit'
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

interface CustomerProfileRow {
  user_id: string
  phone: string
  date_of_birth: string
  address_line1: string
  address_line2: string | null
  town_city: string
  postcode: string
}

// Upsert, not insert: re-registering an email that was never confirmed (the path
// /register?expired=1 sends people down) returns the SAME user id, so a plain insert
// hit the primary key and 500'd after Supabase had already resent the confirmation.
// The latest submission wins, which is right — that's the person about to confirm.
//
// Never fatal: the auth account already exists at this point, and a missing
// customer_profiles row is a state the app already handles (legacy accounts, and
// the /account "Home address" card can create one). Failing here would show an
// error page for a registration that actually succeeded.
async function saveProfile(row: CustomerProfileRow): Promise<void> {
  // customer_profiles is RLS-scoped to auth.uid(), but signUp() doesn't establish a
  // session until the email is confirmed — write via the admin client.
  const admin = createSupabaseAdminClient()
  const { error } = await admin.from('customer_profiles').upsert(row, { onConflict: 'user_id' })
  if (error) captureException(error, { tags: { area: 'register' }, extra: { userId: row.user_id } })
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

    // Bot check first, so unverified requests never reach the postcodes.io lookup
    // or Supabase signUp() further down.
    const turnstileToken = form.get('cf-turnstile-response') as string | null
    if (!(await verifyTurnstile(turnstileToken))) {
      return fail(400, { error: 'Verification failed. Please try again.' })
    }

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

    // With email confirmations on, signUp() never errors for an already-registered
    // email — it returns a user with an empty `identities` array instead, so the
    // response can't be used to probe which emails have accounts. That user must
    // never get a profile write: it isn't the submitter's account.
    const isNewOrUnconfirmedSignup = Boolean(data.user?.identities?.length)
    if (data.user && isNewOrUnconfirmedSignup) {
      await saveProfile({
        user_id: data.user.id,
        phone,
        date_of_birth,
        address_line1,
        address_line2,
        town_city,
        postcode
      })
    }

    // Same destination either way, so an existing email is indistinguishable from
    // a new one.
    return redirect(303, '/register/confirm')
  }
}
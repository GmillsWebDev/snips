

// Import the redirect helper from SvelteKit for navigation
import { redirect } from '@sveltejs/kit'
// Import the type for the layout server load function
import type { LayoutServerLoad } from './$types'
import { postAuthRedirectPath } from '$lib/server/postAuthRedirect'
import { isFeatureEnabled } from '$lib/server/featureFlags'
import { PUBLIC_TURNSTILE_SITE_KEY } from '$env/static/public'

// The load function runs on every request to this layout route.
// It checks if the user is already logged in and prevents access to login/register pages if so.
export const load: LayoutServerLoad = async ({ locals, url }) => {
  // Retrieve the session and user from the session helper
  const { session, user } = await locals.safeGetSession()

  // List of routes that should not be accessible to logged-in users
  const authRoutes = ['/login', '/register', '/forgot-password']
  // If the user is logged in and tries to access an auth-only page, redirect
  // by role — this guard's own redirect() fires before login/register's own
  // load function ever runs, so hardcoding '/dashboard' here bypassed the
  // role-aware postAuthRedirectPath logic entirely and sent an already
  // logged-in owner to the customer dashboard instead of /admin/dashboard.
  if (user && authRoutes.includes(url.pathname)) {
    return redirect(303, await postAuthRedirectPath(locals.supabase, user.id))
  }

  // Fetched once here since login, register, and the booking flow all need
  // it — see platform_feature_flags in barbershop-booking-app-plan.md.
  const turnstileEnabled = await isFeatureEnabled('turnstile_enabled')

  // Return session and user to the layout
  return { session, user, turnstileEnabled, turnstileSiteKey: PUBLIC_TURNSTILE_SITE_KEY }
}
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Service-role Supabase client for e2e tests — bypasses RLS, same as the
// app's own $lib/server/supabase.ts, but standalone since e2e code runs in
// plain Node outside the SvelteKit app.
export function adminClient(): SupabaseClient {
  const url = process.env.PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — check .env.test / .env.test.local are loaded')
  }
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

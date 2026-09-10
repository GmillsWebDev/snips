import { createSupabaseAdminClient } from '$lib/server/supabase'

// Fails open (treated as enabled) if the flag row is missing or the query
// errors — an unreadable flag should never silently turn off protection
// that's otherwise assumed on. Flip a flag off explicitly via the
// platform_feature_flags table when an integration needs to be killed.
export async function isFeatureEnabled(key: string): Promise<boolean> {
  const admin = createSupabaseAdminClient()
  const { data, error } = await admin
    .from('platform_feature_flags')
    .select('enabled')
    .eq('key', key)
    .maybeSingle()

  if (error || !data) return true
  return data.enabled
}

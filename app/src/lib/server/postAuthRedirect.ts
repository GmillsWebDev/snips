import type { SupabaseClient } from '@supabase/supabase-js'
import { getRole } from './getRole'

// Where a user should land after auth (login, password reset) when no
// explicit redirectTo was given — owners/staff go to the admin dashboard,
// everyone else (customers) go to their own dashboard.
export const postAuthRedirectPath = async (supabase: SupabaseClient, userId: string): Promise<string> => {
  const role = await getRole(supabase, userId)
  return role ? '/admin/dashboard' : '/dashboard'
}

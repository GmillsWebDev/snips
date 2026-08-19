import type { SupabaseClient } from '@supabase/supabase-js'

export type CustomerRow = {
  id: string
  shop_id: string
  loyalty_points: number
}

// Every `customers` row belonging to this person across all shops — a
// customer can have one row per shop they've used (customers are scoped by
// shop_id + email, deliberately — see CLAUDE.md's Shared Server Utilities
// note). Looks up by user_id first, then claims any row only matched by
// email and not yet linked to any user (e.g. a guest booking made before
// they had an account, or at a shop they've booked at more recently than
// the one that originally linked their user_id).
export const resolveCustomerRows = async (
  admin: SupabaseClient,
  userId: string,
  email: string | null | undefined
): Promise<CustomerRow[]> => {
  const { data: byUserId } = await admin
    .from('customers')
    .select('id, shop_id, loyalty_points')
    .eq('user_id', userId)

  const rows: CustomerRow[] = byUserId ?? []

  if (email) {
    const { data: byEmail } = await admin
      .from('customers')
      .select('id, shop_id, loyalty_points')
      .eq('email', email)
      .is('user_id', null)

    for (const row of byEmail ?? []) {
      await admin
        .from('customers')
        .update({ user_id: userId, is_guest: false })
        .eq('id', row.id)
      rows.push(row)
    }
  }

  return rows
}

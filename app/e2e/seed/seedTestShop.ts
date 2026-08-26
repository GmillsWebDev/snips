import { createClient } from '@supabase/supabase-js'

// Reusable Playwright fixture — one shop, one owner, one signed-in customer,
// one service, and a full week of availability so get-available-slots always
// has something to offer. seedTestShop() wipes any prior run's data first
// (by deleting the two known auth users, which cascades everything else via
// shops.owner_id references auth.users(id) on delete cascade), so it's safe
// to call at the start of every test run regardless of how the previous one
// ended.
//
// The customer fixture deliberately uses delivered@resend.dev as its real
// email — Resend rejects made-up domains like @example.com synchronously, so
// any test that exercises real notification sending needs this exact address.

export const TEST_SHOP_SLUG = 'playwright-test'
export const OWNER_EMAIL = 'playwright-owner@jottem-test.local'
export const OWNER_PASSWORD = 'PlaywrightTest123!'
export const CUSTOMER_EMAIL = 'delivered@resend.dev'
export const CUSTOMER_PASSWORD = 'PlaywrightTest123!'
export const SERVICE_NAME = 'Test Haircut'
export const SERVICE_DURATION_MINUTES = 30
export const SERVICE_PRICE_PENCE = 2000

export interface SeededFixtures {
  shopId: string
  shopSlug: string
  barberId: string
  serviceId: string
  ownerUserId: string
  customerUserId: string
  customerId: string
}

function adminClient() {
  const url = process.env.PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — check .env.test / .env.test.local are loaded')
  }
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

async function wipeExistingFixture(admin: ReturnType<typeof adminClient>): Promise<void> {
  const { data, error } = await admin.auth.admin.listUsers()
  if (error) throw error

  const stale = data.users.filter((u) => u.email === OWNER_EMAIL || u.email === CUSTOMER_EMAIL)
  for (const user of stale) {
    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id)
    if (deleteErr) throw deleteErr
  }
}

export async function seedTestShop(): Promise<SeededFixtures> {
  const admin = adminClient()

  await wipeExistingFixture(admin)

  const { data: ownerUser, error: ownerErr } = await admin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
  })
  if (ownerErr || !ownerUser.user) throw ownerErr ?? new Error('Owner user creation returned no user')

  const { data: customerUser, error: customerErr } = await admin.auth.admin.createUser({
    email: CUSTOMER_EMAIL,
    password: CUSTOMER_PASSWORD,
    email_confirm: true,
  })
  if (customerErr || !customerUser.user) throw customerErr ?? new Error('Customer user creation returned no user')

  const { data: shop, error: shopErr } = await admin
    .from('shops')
    .insert({ owner_id: ownerUser.user.id, name: 'Playwright Test Shop', slug: TEST_SHOP_SLUG, plan_type: 'solo' })
    .select('id')
    .single()
  if (shopErr || !shop) throw shopErr ?? new Error('Shop insert returned no row')

  const { error: roleErr } = await admin
    .from('user_roles')
    .insert({ user_id: ownerUser.user.id, shop_id: shop.id, role: 'owner' })
  if (roleErr) throw roleErr

  // on_shop_created auto-creates a barber + chair for 'solo' plan shops (see
  // 20260410194651_auth_hooks.sql) — fetch the one it just made rather than
  // creating a second one.
  const { data: barber, error: barberErr } = await admin
    .from('barbers')
    .select('id')
    .eq('shop_id', shop.id)
    .single()
  if (barberErr || !barber) throw barberErr ?? new Error('Expected on_shop_created to auto-create a barber')

  const availabilityRows = Array.from({ length: 7 }, (_, day_of_week) => ({
    barber_id: barber.id,
    day_of_week,
    shift_number: 1,
    start_time: '09:00',
    end_time: '17:00',
    is_working: true,
  }))
  const { error: availErr } = await admin.from('availability_rules').insert(availabilityRows)
  if (availErr) throw availErr

  const { data: service, error: serviceErr } = await admin
    .from('services')
    .insert({
      shop_id: shop.id,
      name: SERVICE_NAME,
      duration_minutes: SERVICE_DURATION_MINUTES,
      price_pence: SERVICE_PRICE_PENCE,
      is_active: true,
      display_order: 1,
    })
    .select('id')
    .single()
  if (serviceErr || !service) throw serviceErr ?? new Error('Service insert returned no row')

  const { data: customer, error: custRowErr } = await admin
    .from('customers')
    .insert({
      shop_id: shop.id,
      user_id: customerUser.user.id,
      first_name: 'Playwright',
      last_name: 'Customer',
      email: CUSTOMER_EMAIL,
      is_guest: false,
    })
    .select('id')
    .single()
  if (custRowErr || !customer) throw custRowErr ?? new Error('Customer row insert returned no row')

  return {
    shopId: shop.id,
    shopSlug: TEST_SHOP_SLUG,
    barberId: barber.id,
    serviceId: service.id,
    ownerUserId: ownerUser.user.id,
    customerUserId: customerUser.user.id,
    customerId: customer.id,
  }
}

-- Add phone to customer_profiles, collected at registration so it can
-- pre-populate the per-shop `customers.phone` field on first booking at a
-- new shop (see CustomerDetails.svelte's `prefill` prop and the
-- joinWaitlist action in book/[slug]/+page.server.ts, both of which
-- previously had no source for a phone number for a logged-in customer
-- booking somewhere for the first time).
alter table public.customer_profiles
  add column phone text not null;

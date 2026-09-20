-- Allow a customer_profiles row to be created with just an address (via the
-- /account "Home address" card) for accounts that pre-date this table and
-- never went through /register's collection of date_of_birth/phone.
-- Nothing else in the app assumes these are non-null: the minimum-age check
-- only ever runs once, at registration, and phone pre-fill already treats a
-- missing value as "fall back to blank". /register itself still always
-- collects all four fields together — this only relaxes the constraint for
-- rows created via the account page's upsert path.
alter table public.customer_profiles
  alter column date_of_birth drop not null,
  alter column phone drop not null;

alter table public.bookings
  add column created_by_staff boolean not null default false;

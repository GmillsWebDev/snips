-- pg_cron (used by send-reminders/expire-pending/expire-waitlist's cron.schedule calls)
-- and pg_net (used by every DB webhook trigger's net.http_post call, and by the same
-- cron jobs to invoke edge functions) have been live on the production project for a
-- long time, but were only ever enabled by hand via the Dashboard's Extensions UI —
-- never captured in a migration. This went unnoticed because neither dependency is
-- validated at CREATE time: cron.schedule(...) only runs (and only then would fail)
-- when a migration actually calls it, and net.http_post(...) is called from inside
-- trigger function bodies, which Postgres doesn't validate against schema existence
-- until the function actually runs.
--
-- Found 2026-08-26 provisioning a staging project from scratch: db push got partway
-- through cleanly, then failed outright on 20260726000000_expire_waitlist_cron.sql
-- with "schema cron does not exist" — proof the ledger had been silently assuming
-- both extensions the whole time. Both were enabled by hand on staging to unblock
-- that push (`create extension pg_cron;` / `create extension pg_net;`, run directly,
-- not as a migration) before this file was written.
--
-- This migration is a no-op everywhere it's already enabled (prod, staging) and only
-- documents the real dependency for the ledger. It does NOT fully fix a from-scratch
-- rebuild predating this file, since 20260726000000 still runs before it in migration
-- order — a truly fresh environment still needs the same manual unblock this file
-- describes, applied before running db push.

create extension if not exists pg_cron;
create extension if not exists pg_net;

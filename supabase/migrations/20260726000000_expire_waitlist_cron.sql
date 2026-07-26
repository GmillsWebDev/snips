-- Schedules the expire-waitlist edge function to run daily at 8am UTC
-- (9am London time), matching the pattern already used for send-reminders
-- and expire-pending: a pg_cron job that calls net.http_post directly,
-- rather than supabase/config.toml's `schedule` key (not used elsewhere
-- in this project's Supabase setup).
select cron.schedule(
  'expire-waitlist',
  '0 8 * * *',
  $$
    select net.http_post(
      url := 'https://yxfkgvkwloxaewjkdjzl.supabase.co/functions/v1/expire-waitlist',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl4Zmtndmt3bG94YWV3amtkanpsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4MjkxOTQsImV4cCI6MjA5MTQwNTE5NH0.SfrUZNqL8l31qAn6I7IroJQ-0zkjDAufwd5E5bbplm0'
      ),
      body := '{}'::jsonb
    )
  $$
);

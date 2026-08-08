-- brevo_message_id predates the Resend migration and has always been null in
-- practice (Brevo was replaced before this column was ever populated).
-- Renaming rather than adding a new column since nothing reads it today.
ALTER TABLE public.notification_log
  RENAME COLUMN brevo_message_id TO resend_message_id;

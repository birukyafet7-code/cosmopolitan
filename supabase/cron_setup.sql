-- Cosmopolitan Clinic — Supabase Scheduled Reminder Cron (Optional Phase 3)
-- Enable pg_cron & pg_net in Supabase Dashboard -> Database -> Extensions,
-- deploy `supabase/functions/send-reminder`, then run this replacing YOUR_PROJECT_REF and YOUR_ANON_KEY.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'cosmopolitan-appointment-reminders',
  '*/5 * * * *',
  $$
  SELECT net.http_post(
    url     := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/send-reminder',
    headers := '{"Authorization": "Bearer YOUR_ANON_KEY", "Content-Type": "application/json"}'::jsonb,
    body    := '{}'::jsonb
  );
  $$
);

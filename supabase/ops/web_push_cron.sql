-- Runs the Web Push queue every minute from inside Supabase.
-- Run this in the Supabase SQL editor AFTER migration 0042 and AFTER you set
-- the Vercel environment variables.
--


create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('web-push-dispatch')
where exists (select 1 from cron.job where jobname = 'web-push-dispatch');

select cron.schedule(
  'web-push-dispatch',
  '* * * * *',
  $job$
  select net.http_get(
    url := 'https://rakeez-lg.vercel.app/api/push-dispatch',
    headers := jsonb_build_object('x-push-secret', 'f24cee855699eeb6da6b797d1ed4c66e5ccd9b9bd45c4324'),
    timeout_milliseconds := 8000
  );
  $job$
);

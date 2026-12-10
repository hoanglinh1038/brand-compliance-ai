-- Scoring without a worker server (deploy on Vercel + Supabase Free).
-- pg_cron calls the app's /api/cron/scoring every minute through pg_net. The endpoint runs retries that are due
-- and returns stuck jobs to the queue. The bearer token is generated here and never leaves the database except
-- in that HTTP header; the app verifies it with check_cron_token(), which only the service role can call.
--
-- After deploying, set the app URL once (SQL Editor):
--   update private.cron_config set app_url = 'https://<your-app>.vercel.app';
-- Until app_url is set the cron job does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.cron_config (
  id      boolean primary key default true check (id),
  app_url text,
  token   text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into private.cron_config (id) values (true) on conflict do nothing;
revoke all on private.cron_config from public, anon, authenticated;

create or replace function public.check_cron_token(p_token text)
returns boolean language sql security definer set search_path = private, public as $$
  select coalesce(length(p_token) = 64 and p_token = (select token from private.cron_config), false);
$$;
revoke execute on function public.check_cron_token(text) from public, anon, authenticated;
grant execute on function public.check_cron_token(text) to service_role;

create or replace function private.trigger_scoring_cron()
returns void language plpgsql security definer set search_path = private, public, extensions as $$
declare
  c private.cron_config;
begin
  select * into c from private.cron_config;
  if c.app_url is null or c.app_url = '' then
    return;
  end if;
  perform net.http_post(
    url := rtrim(c.app_url, '/') || '/api/cron/scoring',
    headers := jsonb_build_object('Authorization', 'Bearer ' || c.token, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end $$;

revoke execute on function private.trigger_scoring_cron() from public, anon, authenticated;

-- Re-running the migration replaces the schedule instead of adding a second one.
select cron.unschedule(jobid) from cron.job where jobname = 'scoring-queue';
select cron.schedule('scoring-queue', '* * * * *', $$ select private.trigger_scoring_cron(); $$);

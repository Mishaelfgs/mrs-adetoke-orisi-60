-- Runs inside the database every minute, so nobody needs the website open.

create extension if not exists pg_cron;

select cron.schedule('birthday-reveal', '* * * * *', 'select public.run_scheduled_reveal()');
select cron.schedule('birthday-cleanup', '17 3 * * *',
  $$delete from public.rate_limits where window_start < now() - interval '2 days'$$);

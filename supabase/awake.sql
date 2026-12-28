-- Moreirart: a small daily task, so a quiet week is less likely to pause the free Supabase project.
-- Run in Supabase > SQL Editor, after security.sql. It only writes the time in its own table: it never touches
-- requests, photos, dates or settings. Supabase does not promise that this counts as activity.
-- One transaction: if anything fails, nothing changes. Safe to run again.
-- To turn it off: select cron.unschedule('moreirart-awake');

begin;

create extension if not exists pg_cron;

-- One row. The private schema is not reachable through the API.
create table if not exists private.awake (
  id boolean primary key default true check (id),
  last_run timestamptz
);
alter table private.awake enable row level security;
revoke all on private.awake from public, anon, authenticated;
insert into private.awake (id) values (true) on conflict do nothing;

-- Every day at 05:17 UTC. The same name replaces the task instead of adding a second one.
select cron.schedule('moreirart-awake', '17 5 * * *', 'update private.awake set last_run = now()');

commit;

-- Check: tasks 1, task_on true, visitor_reads false. last_run is empty until the first 05:17 UTC.
select (select count(*) from cron.job where jobname = 'moreirart-awake') as tasks,
  (select bool_and(active) from cron.job where jobname = 'moreirart-awake') as task_on,
  has_table_privilege('anon', 'private.awake', 'select') as visitor_reads,
  (select last_run from private.awake) as last_run;

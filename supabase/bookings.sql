-- Moreirart: booking requests sent from the site. Run in Supabase > SQL Editor, after security.sql.
-- Nothing to fill in. One transaction: if anything fails, nothing changes. Safe to run again.
--
-- Visitors never touch the table. They can only call two functions:
--   booking_ticket()  gives a signed pass, valid for 2 hours and for one request
--   send_booking(...) checks the pass, the limits and every field, then saves

begin;

do $$
begin
  if to_regprocedure('private.is_admin()') is null then
    raise exception 'Run security.sql first. Nothing was changed.';
  end if;
end $$;

-- 1. The requests. The checks repeat the rules of send_booking as a second barrier.
create table if not exists public.booking_requests (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status     text not null default 'new' check (status in ('new', 'replied', 'booked', 'archived')),
  name       text not null check (char_length(name) between 2 and 80),
  channel    text not null check (channel in ('whatsapp', 'email', 'instagram')),
  contact    text not null check (char_length(contact) between 1 and 254),
  idea       text not null check (char_length(idea) between 10 and 1000),
  placement  text not null check (char_length(placement) between 2 and 80),
  size       text not null check (size in ('small', 'medium', 'large', 'unsure')),
  cover_up   boolean not null default false,
  day        date,
  news       boolean not null default false,
  from_ad    boolean not null default false
);
-- Added later: the person ticked the box that allows messages about open dates and new work.
alter table public.booking_requests add column if not exists news boolean not null default false;
-- Added later: the request came from the page used in ads (book.html).
alter table public.booking_requests add column if not exists from_ad boolean not null default false;
create index if not exists booking_requests_created_at on public.booking_requests (created_at desc);

alter table public.booking_requests enable row level security;
revoke all on public.booking_requests from public, anon, authenticated;
grant select, delete on public.booking_requests to authenticated;
grant update (status, news) on public.booking_requests to authenticated;

drop policy if exists "admin manages requests" on public.booking_requests;
create policy "admin manages requests" on public.booking_requests
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- 2. Used passes and limits. The visitor's IP is kept only as a hash, for one day.
create table if not exists private.booking_secret (
  one    boolean primary key default true check (one),
  secret text not null
);
insert into private.booking_secret (secret)
values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict do nothing;

create table if not exists private.booking_sent (
  pass    uuid primary key,
  ip_hash text,
  sent_at timestamptz not null default now()
);
alter table private.booking_secret enable row level security;
alter table private.booking_sent   enable row level security;
revoke all on private.booking_secret, private.booking_sent from public, anon, authenticated;

create or replace function private.booking_hash(input text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(s.secret || input || s.secret, 'UTF8')), 'hex')
  from private.booking_secret s;
$$;
revoke all on function private.booking_hash(text) from public, anon, authenticated;

-- 3. The pass
create or replace function public.booking_ticket()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare body text := floor(extract(epoch from now()))::bigint || '.' || gen_random_uuid();
begin
  return body || '.' || private.booking_hash('ticket:' || body);
end $$;

-- 4. Saving. Answers with one word, which the site turns into a message.
-- Older versions are replaced, not kept beside the new one. A page that does not send p_news
-- or p_from_ad still works: they count as false.
drop function if exists public.send_booking(text, text, text, text, text, text, text, boolean, date, text);
drop function if exists public.send_booking(text, text, text, text, text, text, text, boolean, date, text, boolean);
create or replace function public.send_booking(
  p_ticket text, p_name text, p_channel text, p_contact text, p_idea text,
  p_placement text, p_size text, p_cover_up boolean, p_day date, p_trap text,
  p_news boolean default false, p_from_ad boolean default false
)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  -- control characters and the ones that flip the direction of the text
  junk constant text := '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]';
  parts text[]; age numeric; pass_id uuid; headers json; ip text; hashed text;
begin
  if coalesce(p_trap, '') <> '' then return 'blocked'; end if;

  -- sizes first, so huge texts cost nothing
  if p_ticket is null or char_length(p_ticket) > 120
    or p_name is null or char_length(p_name) > 200
    or p_contact is null or char_length(p_contact) > 300
    or p_idea is null or char_length(p_idea) > 1500
    or p_placement is null or char_length(p_placement) > 200
  then return 'invalid'; end if;

  if p_ticket !~ '^[0-9]{10}\.[0-9a-f-]{36}\.[0-9a-f]{64}$' then return 'expired'; end if;
  parts := string_to_array(p_ticket, '.');
  if parts[3] <> private.booking_hash('ticket:' || parts[1] || '.' || parts[2]) then return 'expired'; end if;
  age := extract(epoch from now()) - parts[1]::bigint;
  if age > 7200 then return 'expired'; end if;
  if age < 4 then return 'early'; end if;
  pass_id := parts[2]::uuid;

  p_name      := btrim(regexp_replace(regexp_replace(p_name, junk, '', 'g'), '\s+', ' ', 'g'));
  p_placement := btrim(regexp_replace(regexp_replace(p_placement, junk, '', 'g'), '\s+', ' ', 'g'));
  p_idea      := btrim(regexp_replace(replace(p_idea, E'\r', ''), junk, '', 'g'), E' \n\t');
  p_contact   := btrim(regexp_replace(p_contact, junk, '', 'g'));

  if p_channel = 'whatsapp' then
    if p_contact !~ '^\+?[0-9 ().-]+$' then return 'invalid'; end if;
    p_contact := regexp_replace(p_contact, '[ ().-]', '', 'g');
    p_contact := regexp_replace(p_contact, '^00', '+');
    p_contact := regexp_replace(p_contact, '^0(8[0-9]{8})$', '+353\1');   -- Irish mobile typed the local way
    if p_contact !~ '^\+[1-9][0-9]{7,14}$' then return 'invalid'; end if;
  elsif p_channel = 'email' then
    if char_length(p_contact) > 254 or p_contact !~ '^[A-Za-z0-9._%+''-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$' then return 'invalid'; end if;
  elsif p_channel = 'instagram' then
    p_contact := regexp_replace(p_contact, '^@', '');
    if p_contact !~ '^[A-Za-z0-9._]{1,30}$' then return 'invalid'; end if;
  else return 'invalid'; end if;

  if char_length(p_name) not between 2 and 80
    or char_length(p_idea) not between 10 and 1000
    or char_length(p_placement) not between 2 and 80
    or p_size is null or p_size not in ('small', 'medium', 'large', 'unsure')
  then return 'invalid'; end if;

  -- one at a time from here, so parallel requests cannot slip past the limits
  perform pg_advisory_xact_lock(hashtext('moreirart.send_booking'));

  -- same pass again: the first answer was lost on the way, the request is already saved
  if exists (select 1 from private.booking_sent where pass = pass_id) then return 'ok'; end if;

  if p_day is not null and (p_day < (now() at time zone 'Europe/Dublin')::date
    or not exists (select 1 from public.availability a where a.date = p_day))
  then return 'day_closed'; end if;

  delete from private.booking_sent where sent_at < now() - interval '1 day';
  headers := nullif(current_setting('request.headers', true), '')::json;
  ip := coalesce(headers ->> 'cf-connecting-ip', nullif(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), ''));
  hashed := private.booking_hash('ip:' || ip);
  if hashed is not null and (select count(*) from private.booking_sent where ip_hash = hashed and sent_at > now() - interval '1 hour') >= 5 then return 'limit'; end if;
  if (select count(*) from private.booking_sent) >= 100 then return 'limit'; end if;

  insert into private.booking_sent (pass, ip_hash) values (pass_id, hashed);
  insert into public.booking_requests (name, channel, contact, idea, placement, size, cover_up, day, news, from_ad)
  values (p_name, p_channel, p_contact, p_idea, p_placement, p_size, coalesce(p_cover_up, false), p_day, coalesce(p_news, false), coalesce(p_from_ad, false));
  return 'ok';
end $$;

revoke all on function public.booking_ticket() from public;
revoke all on function public.send_booking(text, text, text, text, text, text, text, boolean, date, text, boolean, boolean) from public;
grant execute on function public.booking_ticket() to anon, authenticated;
grant execute on function public.send_booking(text, text, text, text, text, text, text, boolean, date, text, boolean, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

-- 5. Check: rls_on true, visitor_reads false, visitor_writes false, visitor_sends true, send_versions 1.
select c.relrowsecurity as rls_on,
  has_table_privilege('anon', 'public.booking_requests', 'select') as visitor_reads,
  has_table_privilege('anon', 'public.booking_requests', 'insert, update, delete') as visitor_writes,
  has_function_privilege('anon', 'public.booking_ticket()', 'execute')
    and has_function_privilege('anon', 'public.send_booking(text, text, text, text, text, text, text, boolean, date, text, boolean, boolean)', 'execute') as visitor_sends,
  (select count(*) from pg_proc where proname = 'send_booking' and pronamespace = 'public'::regnamespace) as send_versions
from pg_class c where c.oid = 'public.booking_requests'::regclass;

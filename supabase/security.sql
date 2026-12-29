-- Moreirart: database security. Run in Supabase > SQL Editor.
-- Replace ADMIN_EMAIL_HERE below with the email used to sign in to admin.html.
-- Do not commit the file with the real email: this repository is public.
--
-- Everything runs in one transaction: if anything fails, nothing changes.
-- It does not delete or edit any row of the site's data. Safe to run again.

begin;

-- 1. Who is an admin. The private schema is not reachable through the API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table private.admins enable row level security;

insert into private.admins (user_id)
select id from auth.users
where lower(email) = lower('ADMIN_EMAIL_HERE')
  and email_confirmed_at is not null
on conflict do nothing;

do $$
begin
  if not exists (select 1 from private.admins) then
    raise exception 'No confirmed user has that email. Nothing was changed.';
  end if;
end $$;

create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- 2. Remove every old policy on the three tables, so no loose one stays active.
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('availability', 'settings', 'gallery_images')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.availability   enable row level security;
alter table public.settings       enable row level security;
alter table public.gallery_images enable row level security;

-- 3. Table permissions: visitors only read.
revoke all on public.availability, public.settings, public.gallery_images from anon, authenticated;
grant select on public.availability, public.settings, public.gallery_images to anon, authenticated;
grant insert, update, delete on public.availability, public.settings, public.gallery_images to authenticated;

-- 4. Policies.
create policy "public reads dates" on public.availability
  for select to anon, authenticated using (true);
create policy "public reads site texts" on public.settings
  for select to anon, authenticated using (key in ('whatsapp_message', 'styles'));
create policy "public reads visible images" on public.gallery_images
  for select to anon, authenticated using (active);

create policy "admin manages dates" on public.availability
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin manages settings" on public.settings
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin manages images" on public.gallery_images
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- 5. Limits on what can be stored. NOT VALID: applies to new writes, ignores old rows.
alter table public.settings drop constraint if exists settings_value_length;
alter table public.settings add constraint settings_value_length
  check (char_length(value) between 1 and 1000) not valid;

alter table public.gallery_images drop constraint if exists gallery_images_url_source;
alter table public.gallery_images add constraint gallery_images_url_source
  check (url ~ '^(assets/gallery/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)|https://res\.cloudinary\.com/dvimfzimi/image/upload/[A-Za-z0-9_./%-]+)$') not valid;

commit;

-- 6. Check: "policies" should list six rows, and rls_on should be true in all.
select c.relname as table_name, c.relrowsecurity as rls_on, p.policyname, p.cmd, p.roles
from pg_class c
left join pg_policies p on p.tablename = c.relname and p.schemaname = 'public'
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('availability', 'settings', 'gallery_images')
order by 1, 3;

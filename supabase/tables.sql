-- Moreirart: the three original tables. Only for building the database again from zero:
-- the live one already has them. Run in Supabase > SQL Editor, in this order:
--   1. tables.sql   2. create the admin user in Authentication   3. security.sql   4. bookings.sql
-- Safe to run again: it never changes or deletes what already exists.
-- Until security.sql runs, nobody can read or write these tables through the site.

begin;

create table if not exists public.availability (
  id         uuid primary key default gen_random_uuid(),
  date       date not null unique,
  created_at timestamptz default now()
);

create table if not exists public.gallery_images (
  id            uuid primary key default gen_random_uuid(),
  cloudinary_id text not null,
  url           text not null,
  position      integer not null default 0,
  active        boolean not null default true,
  created_at    timestamptz default now()
);

create table if not exists public.settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz default now()
);

alter table public.availability   enable row level security;
alter table public.gallery_images enable row level security;
alter table public.settings       enable row level security;

-- The admin edits these rows, so they must exist.
insert into public.settings (key, value)
values ('whatsapp_message', 'Hi Thiago! I''d love to book a tattoo session with you on {DATE}. Could you let me know how to move forward? Looking forward to it!'),
  ('styles', E'Paletting\nAbstract\nFigurative')
on conflict (key) do nothing;

commit;

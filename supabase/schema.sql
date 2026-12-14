-- Total Mobile Install: database schema for the free Supabase project.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.

create table if not exists requests (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  request_type    text not null,
  full_name       text not null,
  phone           text not null,
  email           text not null,
  service_id      text not null,
  vehicle         text not null,
  location        text not null,
  preferred_date  date,
  message         text,
  status          text not null default 'new'
                  check (status in ('new', 'contacted', 'booked', 'closed', 'spam')),
  notes           text,
  email_sent      boolean not null default false,
  action_clicked  text check (action_clicked in ('urgent', 'quotation'))
);
create index if not exists requests_created_at_idx on requests (created_at desc);
create index if not exists requests_status_idx on requests (status, created_at desc);

-- Keys are SHA-256 hashes; no IP address or email is stored here.
create table if not exists rate_hits (
  key text not null,
  at  timestamptz not null default now()
);
create index if not exists rate_hits_key_at_idx on rate_hits (key, at);
create index if not exists rate_hits_at_idx on rate_hits (at);

-- Row level security on, with no policies: the public anon key can read or write
-- nothing. Only the server-side service role key (Netlify Functions) has access.
alter table requests enable row level security;
alter table rate_hits enable row level security;

-- Records one hit and returns the number of hits for this key inside the window.
create or replace function hit_rate(p_key text, p_window_seconds int)
returns int
language plpgsql
set search_path = public
as $$
declare
  hits int;
begin
  delete from rate_hits where at < now() - interval '1 day';
  insert into rate_hits (key) values (p_key);
  select count(*) into hits
    from rate_hits
   where key = p_key
     and at > now() - make_interval(secs => p_window_seconds);
  return hits;
end;
$$;
revoke execute on function hit_rate(text, int) from public, anon, authenticated;
grant execute on function hit_rate(text, int) to service_role;

-- ---------------------------------------------------------------------------
-- Appointment time windows. The owner sets the windows in the admin Settings
-- page (saved in site_settings below). A window is stored by its times, e.g.
-- '0700-1000' for 7-10 AM, so a booking keeps its real time even if the owner
-- later changes the windows.
-- A request holds its window while it is new, contacted or booked. Closed or
-- spam frees it. The unique index allows one held request per date and window,
-- so two customers can never take the same window, even at the same moment.
alter table requests add column if not exists preferred_window text;
-- Earlier versions stored the names morning / midday / afternoon.
alter table requests drop constraint if exists requests_preferred_window_check;
update requests
   set preferred_window = case preferred_window
         when 'morning' then '0700-1000'
         when 'midday' then '1000-1300'
         when 'afternoon' then '1300-1700'
       end
 where preferred_window in ('morning', 'midday', 'afternoon');
alter table requests drop constraint if exists requests_preferred_window_format;
alter table requests add constraint requests_preferred_window_format
  check (preferred_window ~ '^([01][0-9]|2[0-3])[0-5][0-9]-([01][0-9]|2[0-4])[0-5][0-9]$');
-- Customer emails about the appointment, remembered as 'date|window' so each
-- booked time is confirmed and reminded once (moving it sends new ones).
alter table requests add column if not exists confirmed_slot text;
-- "How did you hear about us?" from the request form (optional).
alter table requests add column if not exists heard_from text;
alter table requests add column if not exists heard_from_detail text;
-- Technicians assigned to the appointment (ids from the Technicians setting).
alter table requests add column if not exists technician_ids text[] not null default '{}';
-- Quotations sent from admin (line items, note, total) and when the customer booked from it.
alter table requests add column if not exists quote jsonb;
alter table requests add column if not exists quote_sent_at timestamptz;
alter table requests add column if not exists quote_accepted_at timestamptz;
-- Quote declined by the customer; the one follow-up for an unbooked quote; the review request after a job.
alter table requests add column if not exists quote_declined_at timestamptz;
alter table requests add column if not exists quote_followup_at timestamptz;
-- When the team can't keep a time (emergency etc.): the customer's private link to pick a new one.
alter table requests add column if not exists rebook_v text;
-- VIN, plate number and VIN camera features, kept apart from the customer's message.
alter table requests add column if not exists vin_number text;
alter table requests add column if not exists plate_number text;
alter table requests add column if not exists camera_features text;

-- Unfinished requests ("Didn't finish"): saved after the form's contact step so the
-- team can call back. Only the server (service role) reads or writes this table.
create table if not exists request_leads (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  full_name     text not null,
  phone         text not null,
  location      text,
  service_id    text,
  request_type  text,
  key_hash      text not null,
  completed_at  timestamptz,
  request_id    uuid,
  dismissed_at  timestamptz
);
create index if not exists request_leads_open_idx on request_leads (created_at desc) where completed_at is null and dismissed_at is null;
alter table request_leads enable row level security;
alter table requests add column if not exists rebook_reason text;
alter table requests add column if not exists rebook_sent_at timestamptz;
alter table requests add column if not exists review_sent_at timestamptz;
-- Damage photos sent with the request: paths in the private request-photos bucket.
alter table requests add column if not exists photos text[] not null default '{}';
-- The car diagram on the form (which glass, chip/crack/shattered, size), the make
-- for price matching, and the price estimate the customer was shown.
alter table requests add column if not exists damaged_parts text[] not null default '{}';
alter table requests add column if not exists damage_type text;
alter table requests add column if not exists damage_size text;
alter table requests add column if not exists vehicle_make text;
alter table requests add column if not exists estimate jsonb;

-- Private storage for request photos. Only the server (service role) reads or
-- writes it; admin shows photos through its own signed-in route.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-photos', 'request-photos', false, 409600, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;
alter table requests add column if not exists reminder_sent_for text;
create unique index if not exists requests_window_held_idx
  on requests (preferred_date, preferred_window)
  where preferred_window is not null and status in ('new', 'contacted', 'booked');

-- Some new projects don't grant table access automatically. Server role only.
grant select, insert, update, delete on requests, rate_hits to service_role;
revoke all on requests, rate_hits from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin accounts (invite only). The superadmin row is created automatically on
-- first sign-in from SUPERADMIN_EMAIL + ADMIN_PASSWORD.
-- Permissions: requests.view, requests.edit, requests.delete, team.manage

create table if not exists admin_users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique check (email = lower(email)),
  password_hash  text not null,
  role           text not null default 'viewer'
                 check (role in ('superadmin', 'manager', 'editor', 'viewer', 'technician', 'custom')),
  permissions    text[] not null default '{}',
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

create table if not exists admin_invites (
  id           uuid primary key default gen_random_uuid(),
  email        text not null check (email = lower(email)),
  role         text not null check (role in ('manager', 'editor', 'viewer', 'technician', 'custom')),
  permissions  text[] not null default '{}',
  token_hash   text not null unique,
  invited_by   uuid references admin_users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  used_at      timestamptz,
  revoked      boolean not null default false
);
create index if not exists admin_invites_email_idx on admin_invites (email);
-- The Technician role (sees and finishes only their own jobs), for databases set up earlier.
alter table admin_users drop constraint if exists admin_users_role_check;
alter table admin_users add constraint admin_users_role_check
  check (role in ('superadmin', 'manager', 'editor', 'viewer', 'technician', 'custom'));
alter table admin_invites drop constraint if exists admin_invites_role_check;
alter table admin_invites add constraint admin_invites_role_check
  check (role in ('manager', 'editor', 'viewer', 'technician', 'custom'));

-- One-time email codes. Only a salted hash of the code is stored.
create table if not exists admin_otps (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  purpose     text not null check (purpose in ('invite', 'reset')),
  code_hash   text not null,
  salt        text not null,
  payload     jsonb not null default '{}',
  attempts    int not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index if not exists admin_otps_email_idx on admin_otps (email, purpose, created_at desc);

-- Server-side sessions, so deactivating an account signs it out immediately.
create table if not exists admin_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references admin_users (id) on delete cascade,
  token_hash  text not null unique,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists admin_sessions_user_idx on admin_sessions (user_id);

alter table admin_users    enable row level security;
alter table admin_invites  enable row level security;
alter table admin_otps     enable row level security;
alter table admin_sessions enable row level security;
grant select, insert, update, delete
  on admin_users, admin_invites, admin_otps, admin_sessions to service_role;
revoke all on admin_users, admin_invites, admin_otps, admin_sessions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Site settings edited in the admin page. Key 'schedule' holds the booking
-- schedule: time windows, working days, days ahead, notice and closed dates
-- (checked by checkSchedule in src/content/schedule.js before saving).
create table if not exists site_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references admin_users (id) on delete set null
);
alter table site_settings enable row level security;
grant select, insert, update, delete on site_settings to service_role;
revoke all on site_settings from anon, authenticated;

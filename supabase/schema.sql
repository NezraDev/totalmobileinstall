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

-- Some new projects don't grant table access automatically. Server role only.
grant select, insert, update, delete on requests, rate_hits to service_role;
revoke all on requests, rate_hits from anon, authenticated;

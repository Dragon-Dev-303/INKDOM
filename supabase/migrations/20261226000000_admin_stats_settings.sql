-- Admin panel, part 2: statistics and game settings. Requires 20261208000000_admin.sql and
-- 20261209000000_game_modes.sql. Server-only: anon/authenticated get no access.

-- ---------------------------------------------------------------- settings (closed modes, closed room types, message of the day)
create table if not exists public.game_settings (
  key        text primary key check (char_length(key) between 1 and 40),
  value      jsonb not null check (jsonb_typeof(value) = 'object' and pg_column_size(value) < 8000),
  updated_at timestamptz not null default now(),
  updated_by text check (char_length(updated_by) <= 320)
);
alter table public.game_settings enable row level security;
revoke all on public.game_settings from anon, authenticated;
grant select, insert, update on public.game_settings to service_role;

-- ---------------------------------------------------------------- numbers per day (UTC), for the charts
create or replace function public.admin_stats(p_days integer default 30)
returns jsonb
language sql
security definer
stable
set search_path = ''
as $$
  with span as (
    select (now() at time zone 'utc')::date - (least(greatest(p_days, 1), 365) - 1) as first_day,
           (now() at time zone 'utc')::date as last_day
  ),
  days as (
    select g::date as day from span, generate_series(span.first_day::timestamp, span.last_day::timestamp, interval '1 day') g
  ),
  matches as (
    select (m.created_at at time zone 'utc')::date as day, m.mode, coalesce(m.details ->> 'room', 'classic') as room, m.duration_seconds
      from public.online_matches m, span
     where m.created_at >= span.first_day::timestamp at time zone 'utc'
  ),
  signups as (
    select (p.created_at at time zone 'utc')::date as day
      from public.profiles p, span
     where p.created_at >= span.first_day::timestamp at time zone 'utc'
  ),
  paid as (
    select (y.paid_at at time zone 'utc')::date as day, y.amount_cents
      from public.payments y, span
     where y.status = 'paid' and y.paid_at >= span.first_day::timestamp at time zone 'utc'
  )
  select jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'matches', (select count(*) from matches m where m.day = d.day),
        'players', (select count(*) from signups s where s.day = d.day),
        'revenue_cents', (select coalesce(sum(y.amount_cents), 0) from paid y where y.day = d.day)
      ) order by d.day) from days d),
    'modes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.mode, 'matches', x.n) order by x.n desc), '[]'::jsonb)
                from (select mode, count(*) as n from matches group by mode) x),
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object('id', x.room, 'matches', x.n) order by x.n desc), '[]'::jsonb)
                from (select room, count(*) as n from matches group by room) x),
    'avg_seconds', (select round(avg(duration_seconds)) from matches)
  );
$$;
revoke all on function public.admin_stats(integer) from public, anon, authenticated;
grant execute on function public.admin_stats(integer) to service_role;

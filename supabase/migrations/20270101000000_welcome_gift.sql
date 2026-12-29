-- Stikaboom: a gift of points for everybody who joins during a campaign (Admin → Economy: Welcome gift).
-- `game_settings` key "welcome": {title, points, firstDay, lastDay (UTC, inclusive), limit (players, 0 = no limit)}.
-- Requires 20261228000000_meta_game.sql. Safe to run twice.
create table if not exists public.welcome_gifts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  points     integer not null check (points > 0),
  title      text not null,
  created_at timestamptz not null default now()
);
alter table public.welcome_gifts enable row level security;
revoke all on public.welcome_gifts from anon, authenticated;

-- The first campaign: the test play. A campaign that is already saved stays as it is.
insert into public.game_settings (key, value) values ('welcome', '{"title": "Test play", "points": 1000, "firstDay": "2026-12-28", "lastDay": "2027-01-15", "limit": 1000}') on conflict (key) do nothing;

-- The gift on offer: for visitors (null) while the campaign runs; for a player who joined during it, has
-- confirmed the email and has not collected yet. They have a week after the last day to come and get it.
create or replace function public.welcome_offer(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', g.value ->> 'title', 'points', (g.value ->> 'points')::integer, 'lastDay', g.value ->> 'lastDay', 'limit', (g.value ->> 'limit')::integer)
    from public.game_settings g
   where g.key = 'welcome' and g.value ? 'points'
     and (now() at time zone 'utc')::date between (g.value ->> 'firstDay')::date and (g.value ->> 'lastDay')::date + case when p_user is null then 0 else 7 end
     and ((g.value ->> 'limit')::integer = 0 or (select count(*) from public.welcome_gifts w where w.created_at >= ((g.value ->> 'firstDay')::timestamp at time zone 'utc')) < (g.value ->> 'limit')::integer)
     and (p_user is null or (
       not exists (select 1 from public.welcome_gifts w where w.user_id = p_user)
       and exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null
                    and (u.created_at at time zone 'utc')::date between (g.value ->> 'firstDay')::date and (g.value ->> 'lastDay')::date)));
$$;

create or replace function public.claim_welcome(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_bal integer;
begin
  -- One at a time, so the limit holds and nobody collects twice.
  perform pg_advisory_xact_lock(hashtext('welcome_gift'));
  v := public.welcome_offer(p_user);
  if v is null then raise exception 'no_reward'; end if;
  insert into public.welcome_gifts (user_id, points, title) values (p_user, (v ->> 'points')::integer, v ->> 'title');
  v_bal := public.meta_points(p_user, (v ->> 'points')::integer, 'reward', 'Welcome gift: ' || (v ->> 'title'));
  return jsonb_build_object('points', (v ->> 'points')::integer, 'balance', v_bal);
end $$;

revoke all on function public.welcome_offer(uuid) from public, anon, authenticated;
revoke all on function public.claim_welcome(uuid) from public, anon, authenticated;
grant execute on function public.welcome_offer(uuid) to service_role;
grant execute on function public.claim_welcome(uuid) to service_role;
grant select on public.welcome_gifts to service_role;

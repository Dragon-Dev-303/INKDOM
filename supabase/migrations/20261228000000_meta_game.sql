-- Inkdom: everything around the matches (GDD §4, §9-§12, §16; INKDOM_Admin_Plan.md §12).
-- Player statistics, seasons, events, daily rewards, inbox, reports, teams, territory and sieges.
-- Requires all earlier migrations. Server-only: every table has RLS on without policies and every
-- function may only be run by the service role. Game numbers (prices, incomes) are passed in by
-- the server, which takes them from src/meta/economy.ts and the admin panel.
--
-- Functions report a rule that was broken with RAISE EXCEPTION '<code>' (SQLSTATE P0001): the
-- whole call is rolled back and src/lib/server/meta/db.ts turns the code into a message.

-- ---------------------------------------------------------------- wallet: two more reasons
alter table public.point_ledger drop constraint if exists point_ledger_reason_check;
alter table public.point_ledger add constraint point_ledger_reason_check
  check (reason in ('purchase', 'spend', 'refund', 'adjust', 'reward', 'team'));

-- ---------------------------------------------------------------- admin log: new kinds of targets
alter table public.admin_audit drop constraint if exists admin_audit_target_type_check;
alter table public.admin_audit add constraint admin_audit_target_type_check
  check (target_type in ('player', 'payment', 'room', 'server', 'team', 'world', 'event', 'shop', 'report'));

-- ---------------------------------------------------------------- tables
create table if not exists public.seasons (
  number    integer primary key check (number between 1 and 9999),
  name      text not null check (char_length(name) between 2 and 60),
  theme     text not null default '' check (char_length(theme) <= 200),
  starts_at timestamptz not null,
  ends_at   timestamptz not null,
  -- [{"top": 1, "points": 500}, {"top": 10, "points": 200}]: the first line that fits counts.
  rewards   jsonb not null default '[]'::jsonb check (jsonb_typeof(rewards) = 'array' and pg_column_size(rewards) < 4000),
  closed_at timestamptz,
  check (ends_at > starts_at)
);

create table if not exists public.game_events (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (char_length(kind) between 1 and 30),
  title         text not null check (char_length(title) between 2 and 80),
  description   text not null default '' check (char_length(description) <= 500),
  city_id       text check (char_length(city_id) <= 60),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  xp_bonus      integer not null default 0 check (xp_bonus between 0 and 200),
  reward_points integer not null default 0 check (reward_points between 0 and 1000),
  -- No sieges in the city (or anywhere, without a city) while it lasts.
  truce         boolean not null default false,
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists game_events_time_idx on public.game_events (ends_at desc);

create table if not exists public.event_claims (
  event_id uuid not null references public.game_events (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  points   integer not null,
  at       timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- season 0 = all time.
create table if not exists public.player_stats (
  season      integer not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  rating      integer not null default 1000,
  xp          integer not null default 0,
  matches     integer not null default 0,
  wins        integer not null default 0,
  losses      integer not null default 0,
  draws       integer not null default 0,
  kos         integer not null default 0,
  deaths      integer not null default 0,
  captures    integer not null default 0,
  defences    integer not null default 0,
  streak      integer not null default 0,
  best_streak integer not null default 0,
  seconds     integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (season, user_id)
);
create index if not exists player_stats_rank_idx on public.player_stats (season, rating desc, wins desc);

create table if not exists public.daily_claims (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  streak  integer not null check (streak >= 1),
  points  integer not null check (points >= 0),
  primary key (user_id, day)
);

create table if not exists public.boss_builds (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  build      jsonb not null check (jsonb_typeof(build) = 'object' and pg_column_size(build) < 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('system', 'team', 'siege', 'reward', 'diplomacy', 'direct')),
  from_user    uuid references auth.users (id) on delete set null,
  from_name    text not null check (char_length(from_name) between 1 and 40),
  subject      text not null check (char_length(subject) between 1 and 120),
  body         text not null default '' check (char_length(body) <= 2000),
  action_label text check (char_length(action_label) <= 40),
  action_href  text check (char_length(action_href) <= 200 and action_href like '/%' and action_href not like '//%'),
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists messages_user_idx on public.messages (user_id, created_at desc);
create index if not exists messages_unread_idx on public.messages (user_id) where read_at is null;

create table if not exists public.user_blocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (user_id, blocked)
);

create table if not exists public.player_reports (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  reporter    uuid references auth.users (id) on delete set null,
  target_user uuid references auth.users (id) on delete set null,
  target_name text not null check (char_length(target_name) between 1 and 40),
  reason      text not null check (char_length(reason) between 1 and 60),
  details     text not null default '' check (char_length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution  text check (char_length(resolution) <= 200),
  handled_by  text check (char_length(handled_by) <= 320),
  handled_at  timestamptz
);
create index if not exists player_reports_status_idx on public.player_reports (status, created_at desc);

create table if not exists public.factions (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 3 and 24),
  tag          text not null check (tag ~ '^[A-Z0-9]{2,4}$'),
  emblem       text not null check (char_length(emblem) between 1 and 4),
  color        text not null check (color ~ '^#[0-9a-f]{6}$'),
  secondary    text not null check (secondary ~ '^#[0-9a-f]{6}$'),
  motto        text not null default '' check (char_length(motto) <= 80),
  treasury     integer not null default 0 check (treasury >= 0),
  created_at   timestamptz not null default now(),
  disbanded_at timestamptz
);
create unique index if not exists factions_name_uq on public.factions (lower(name)) where disbanded_at is null;
create unique index if not exists factions_tag_uq on public.factions (tag) where disbanded_at is null;

create table if not exists public.faction_members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  faction_id   uuid not null references public.factions (id) on delete cascade,
  role         text not null check (role in ('founder', 'co-leader', 'officer', 'member', 'recruit')),
  contribution integer not null default 0,
  joined_at    timestamptz not null default now()
);
create index if not exists faction_members_faction_idx on public.faction_members (faction_id);
create unique index if not exists faction_members_founder_uq on public.faction_members (faction_id) where role = 'founder';

create table if not exists public.faction_invites (
  faction_id uuid not null references public.factions (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (faction_id, user_id)
);

create table if not exists public.faction_ledger (
  id            bigint generated always as identity primary key,
  faction_id    uuid not null references public.factions (id) on delete cascade,
  created_at    timestamptz not null default now(),
  delta         integer not null check (delta <> 0),
  reason        text not null check (char_length(reason) between 1 and 120),
  by_name       text not null default 'System' check (char_length(by_name) <= 40),
  balance_after integer not null
);
create index if not exists faction_ledger_idx on public.faction_ledger (faction_id, id desc);

create table if not exists public.faction_log (
  id          bigint generated always as identity primary key,
  faction_id  uuid not null references public.factions (id) on delete cascade,
  created_at  timestamptz not null default now(),
  kind        text not null check (kind in ('siege-won', 'siege-lost', 'defended', 'building-lost', 'aid', 'diplomacy', 'member')),
  building_id text check (char_length(building_id) <= 80),
  opponent    uuid references public.factions (id) on delete set null,
  summary     text not null check (char_length(summary) between 1 and 200),
  points      integer not null default 0
);
create index if not exists faction_log_idx on public.faction_log (faction_id, id desc);

-- One row per pair of teams, a < b. `pending` = an offer the other side has not answered.
create table if not exists public.faction_relations (
  a           uuid not null references public.factions (id) on delete cascade,
  b           uuid not null references public.factions (id) on delete cascade,
  kind        text check (kind in ('alliance', 'ceasefire', 'war', 'cooldown')),
  since       timestamptz not null default now(),
  expires_at  timestamptz,
  reputation  integer not null default 0 check (reputation between -100 and 100),
  pending     text check (pending in ('alliance', 'ceasefire')),
  proposed_by uuid references public.factions (id) on delete set null,
  primary key (a, b),
  check (a < b)
);

create table if not exists public.worlds (
  id         text primary key check (id ~ '^w[a-z0-9]{6}$'),
  name       text not null check (char_length(name) between 3 and 30),
  owner      uuid references auth.users (id) on delete set null,
  code       text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.world_members (
  world_id text not null references public.worlds (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  primary key (world_id, user_id)
);

-- Only buildings somebody holds or has touched have a row; the map itself is src/meta/world.ts.
create table if not exists public.buildings (
  id           text primary key check (char_length(id) <= 80),
  world_id     text not null check (char_length(world_id) <= 20),
  city_id      text not null check (char_length(city_id) <= 60),
  owner        uuid references public.factions (id) on delete set null,
  captured_by  uuid references auth.users (id) on delete set null,
  captured_at  timestamptz,
  defence      integer not null default 1 check (defence between 1 and 10),
  repair       integer not null default 100 check (repair between 0 and 100),
  garrison     integer not null default 1 check (garrison between 0 and 3),
  shield_until timestamptz
);
create index if not exists buildings_city_idx on public.buildings (world_id, city_id);
create index if not exists buildings_owner_idx on public.buildings (owner) where owner is not null;

create table if not exists public.sieges (
  id            uuid primary key default gen_random_uuid(),
  building_id   text not null check (char_length(building_id) <= 80),
  building_name text not null check (char_length(building_name) <= 80),
  world_id      text not null,
  city_id       text not null,
  attacker      uuid not null references public.factions (id) on delete cascade,
  defender      uuid references public.factions (id) on delete set null,
  declared_by   uuid references auth.users (id) on delete set null,
  status        text not null default 'open' check (status in ('open', 'playing', 'done', 'expired')),
  winner        text check (winner in ('attacker', 'defender')),
  attacker_boss text check (char_length(attacker_boss) <= 40),
  defender_boss text check (char_length(defender_boss) <= 40),
  created_at    timestamptz not null default now(),
  -- The defenders have until then to take their places.
  muster_until  timestamptz not null default now(),
  expires_at    timestamptz not null,
  ended_at      timestamptz,
  duration      integer
);
create unique index if not exists sieges_building_live_uq on public.sieges (building_id) where status in ('open', 'playing');
create unique index if not exists sieges_attacker_live_uq on public.sieges (attacker) where status in ('open', 'playing');
create index if not exists sieges_building_idx on public.sieges (building_id, created_at desc);
create index if not exists sieges_ended_idx on public.sieges (ended_at desc) where status = 'done';

create table if not exists public.city_wonders (
  city_id  text not null check (char_length(city_id) <= 60),
  type     text not null check (type in ('command-tower', 'research-lab', 'shield-generator', 'transport-hub')),
  progress integer not null default 0 check (progress >= 0),
  built_at timestamptz,
  used_at  timestamptz,
  primary key (city_id, type)
);

create table if not exists public.territory_days (
  day        date primary key,
  settled_at timestamptz not null default now()
);

create table if not exists public.rate_hits (
  key    text not null check (char_length(key) <= 120),
  slot   timestamptz not null,
  hits   integer not null default 1,
  primary key (key, slot)
);

do $$
declare t text;
begin
  foreach t in array array['seasons', 'game_events', 'event_claims', 'player_stats', 'daily_claims', 'boss_builds', 'messages', 'user_blocks',
    'player_reports', 'factions', 'faction_members', 'faction_invites', 'faction_ledger', 'faction_log', 'faction_relations', 'worlds',
    'world_members', 'buildings', 'sieges', 'city_wonders', 'territory_days', 'rate_hits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ================================================================ helpers
-- What other players see. An email address is never used as a name.
create or replace function public.meta_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select left(coalesce(nullif(p.display_name, ''), p.username), 32) from public.profiles p where p.user_id = p_user), 'Player');
$$;

create or replace function public.meta_message(p_user uuid, p_kind text, p_from text, p_subject text, p_body text, p_label text default null, p_href text default null, p_from_user uuid default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.messages (user_id, kind, from_name, from_user, subject, body, action_label, action_href)
  values (p_user, p_kind, left(p_from, 40), p_from_user, left(p_subject, 120), left(p_body, 2000), p_label, p_href);
$$;

create or replace function public.meta_message_team(p_faction uuid, p_kind text, p_from text, p_subject text, p_body text, p_label text default null, p_href text default null)
returns void language sql security definer set search_path = '' as $$
  select public.meta_message(m.user_id, p_kind, p_from, p_subject, p_body, p_label, p_href) from public.faction_members m where m.faction_id = p_faction;
$$;

-- Points into (or out of) a wallet. Taking more than there is fails.
create or replace function public.meta_points(p_user uuid, p_delta integer, p_reason text, p_note text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_bal integer;
begin
  insert into public.profiles (user_id) values (p_user) on conflict (user_id) do nothing;
  select p.balance into v_bal from public.profiles p where p.user_id = p_user for update;
  if p_delta = 0 then return v_bal; end if;
  if p_delta < 0 and v_bal + p_delta < 0 then raise exception 'insufficient_points'; end if;
  update public.profiles p set balance = p.balance + p_delta, updated_at = now() where p.user_id = p_user returning p.balance into v_bal;
  insert into public.point_ledger (user_id, delta, reason, balance_after, note) values (p_user, p_delta, p_reason, v_bal, left(p_note, 200));
  return v_bal;
end $$;

-- Points into (or out of) a team's treasury.
create or replace function public.meta_treasury(p_faction uuid, p_delta integer, p_reason text, p_by text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_bal integer;
begin
  select f.treasury into v_bal from public.factions f where f.id = p_faction for update;
  if p_delta = 0 then return v_bal; end if;
  if v_bal + p_delta < 0 then raise exception 'treasury_empty'; end if;
  update public.factions f set treasury = f.treasury + p_delta where f.id = p_faction returning f.treasury into v_bal;
  insert into public.faction_ledger (faction_id, delta, reason, by_name, balance_after) values (p_faction, p_delta, left(p_reason, 120), left(p_by, 40), v_bal);
  return v_bal;
end $$;

create or replace function public.meta_rank(p_role text) returns integer
language sql immutable set search_path = '' as $$
  select case p_role when 'founder' then 5 when 'co-leader' then 4 when 'officer' then 3 when 'member' then 2 when 'recruit' then 1 else 0 end;
$$;

-- The caller's membership, at least of the given rank.
create or replace function public.meta_member(p_user uuid, p_min_rank integer default 1)
returns public.faction_members language plpgsql stable security definer set search_path = '' as $$
declare m public.faction_members%rowtype;
begin
  select * into m from public.faction_members x where x.user_id = p_user;
  if not found then raise exception 'no_team'; end if;
  if public.meta_rank(m.role) < p_min_rank then raise exception 'no_permission'; end if;
  return m;
end $$;

create or replace function public.meta_season() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.number from public.seasons s where now() between s.starts_at and s.ends_at and s.closed_at is null order by s.number desc limit 1), 0);
$$;

-- Kind of relation in force between two teams (null = none).
create or replace function public.meta_relation(p_x uuid, p_y uuid) returns text
language sql stable security definer set search_path = '' as $$
  select r.kind from public.faction_relations r
   where r.a = least(p_x, p_y) and r.b = greatest(p_x, p_y) and (r.expires_at is null or r.expires_at > now());
$$;

-- A saved setting of the admin panel (null = never saved).
create or replace function public.meta_setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$ select g.value from public.game_settings g where g.key = p_key; $$;

-- ================================================================ rate limits shared by all servers
create or replace function public.rate_hit(p_key text, p_limit integer, p_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_slot timestamptz := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds); v_hits integer;
begin
  insert into public.rate_hits as r (key, slot) values (left(p_key, 120), v_slot)
  on conflict (key, slot) do update set hits = r.hits + 1 returning r.hits into v_hits;
  if random() < 0.01 then delete from public.rate_hits where slot < now() - interval '1 day'; end if;
  return v_hits > p_limit;
end $$;

-- ================================================================ statistics after every online match
create or replace function public.apply_match_stats(m public.online_matches)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_players jsonb := m.details -> 'players';
  v_seasons integer[] := array[0];
  v_season integer;
  v_bonus integer;
  v_avg_win numeric; v_avg_lose numeric; v_teams integer;
  r record; v_change integer; v_score numeric; v_expected numeric; v_mine numeric; v_theirs numeric;
begin
  -- Rows from before the game modes: only the two bosses are known.
  if v_players is null or jsonb_typeof(v_players) <> 'array' then
    v_players := jsonb_build_array(
      jsonb_build_object('user', m.attacker_user, 'team', 'ATTACKER', 'kos', 0), jsonb_build_object('user', m.defender_user, 'team', 'DEFENDER', 'kos', 0));
  end if;
  select s.number into v_season from public.seasons s where m.created_at between s.starts_at and s.ends_at and s.closed_at is null order by s.number desc limit 1;
  if v_season is not null then v_seasons := v_seasons || v_season; end if;
  select coalesce(max(e.xp_bonus), 0) into v_bonus from public.game_events e where m.created_at between e.starts_at and e.ends_at;

  foreach v_season in array v_seasons loop
    insert into public.player_stats (season, user_id)
    select distinct v_season, u.id from jsonb_array_elements(v_players) x join auth.users u on u.id::text = x ->> 'user'
    on conflict do nothing;

    -- Rating: everybody against the average of the other teams. Custom rooms do not count.
    create temporary table if not exists meta_seats (user_id uuid, team text, xp integer, kos integer, deaths integer, rating integer) on commit drop;
    delete from meta_seats where true;
    insert into meta_seats
    select u.id, x ->> 'team', coalesce((x ->> 'xp')::numeric, 0)::integer, coalesce((x ->> 'kos')::numeric, 0)::integer, coalesce((x ->> 'deaths')::numeric, 0)::integer, s.rating
      from jsonb_array_elements(v_players) x join auth.users u on u.id::text = x ->> 'user' join public.player_stats s on s.season = v_season and s.user_id = u.id;
    select count(distinct team) into v_teams from meta_seats;

    for r in select * from meta_seats loop
      v_change := 0;
      if v_teams >= 2 and coalesce(m.mode, 'siege') <> 'custom' then
        select avg(rating) into v_mine from meta_seats where team = r.team;
        select avg(rating) into v_theirs from meta_seats where team <> r.team;
        v_expected := 1 / (1 + power(10::numeric, (v_theirs - v_mine) / 400));
        v_score := case when m.winner is null then 0.5 when m.winner = r.team then 1 else 0 end;
        v_change := round(32 * (v_score - v_expected));
      end if;
      update public.player_stats s set
        rating = greatest(100, s.rating + v_change),
        xp = s.xp + r.xp + (r.xp * v_bonus) / 100,
        matches = s.matches + 1,
        wins = s.wins + (m.winner is not distinct from r.team)::integer,
        losses = s.losses + (m.winner is not null and m.winner <> r.team)::integer,
        draws = s.draws + (m.winner is null)::integer,
        kos = s.kos + r.kos, deaths = s.deaths + r.deaths,
        captures = s.captures + (m.reason = 'CAPTURE' and m.winner = r.team)::integer,
        defences = s.defences + (m.reason = 'TIMEOUT' and m.winner = 'DEFENDER' and r.team = 'DEFENDER' and coalesce(m.mode, 'siege') = 'siege')::integer,
        streak = case when m.winner = r.team then s.streak + 1 when m.winner is null then s.streak else 0 end,
        best_streak = greatest(s.best_streak, case when m.winner = r.team then s.streak + 1 else 0 end),
        seconds = s.seconds + m.duration_seconds::integer, updated_at = now()
      where s.season = v_season and s.user_id = r.user_id;
    end loop;
  end loop;
end $$;

-- A problem with the statistics must never cost the match result itself.
create or replace function public.online_match_saved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.apply_match_stats(new);
  exception when others then
    raise warning 'statistics of match % not saved: %', new.id, sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists on_online_match_saved on public.online_matches;
create trigger on_online_match_saved after insert on public.online_matches for each row execute function public.online_match_saved();

-- ================================================================ player: profile, daily reward, boss
create or replace function public.meta_me(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_user,
    'name', public.meta_name(p_user),
    'joined_at', (select p.created_at from public.profiles p where p.user_id = p_user),
    'stats', (select to_jsonb(s) from public.player_stats s where s.season = 0 and s.user_id = p_user),
    'season', (select jsonb_build_object('number', s.season, 'rating', s.rating, 'rank',
                 (select count(*) + 1 from public.player_stats o where o.season = s.season and (o.rating > s.rating or (o.rating = s.rating and o.wins > s.wins))))
                 from public.player_stats s where s.user_id = p_user and s.season = public.meta_season() and s.season > 0),
    'team', (select jsonb_build_object('id', f.id, 'name', f.name, 'tag', f.tag, 'emblem', f.emblem, 'color', f.color, 'secondary', f.secondary, 'motto', f.motto, 'role', m.role)
               from public.faction_members m join public.factions f on f.id = m.faction_id where m.user_id = p_user),
    'boss', (select b.build from public.boss_builds b where b.user_id = p_user),
    'daily', jsonb_build_object(
      'today', (now() at time zone 'utc')::date,
      'claimed', exists (select 1 from public.daily_claims d where d.user_id = p_user and d.day = (now() at time zone 'utc')::date),
      'streak', coalesce((select d.streak from public.daily_claims d where d.user_id = p_user and d.day >= (now() at time zone 'utc')::date - 1 order by d.day desc limit 1), 0)),
    'matches', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select o.id, o.created_at, o.mode, o.winner, o.reason, o.duration_seconds, o.details
          from public.online_matches o
         where o.attacker_user = p_user or o.defender_user = p_user or o.details -> 'players' @> jsonb_build_array(jsonb_build_object('user', p_user))
         order by o.created_at desc limit 20) x), '[]'::jsonb));
$$;
create index if not exists online_matches_players_idx on public.online_matches using gin ((details -> 'players') jsonb_path_ops);

-- Once per day (UTC). The streak starts again after a missed day; the rewards repeat after the last one.
create or replace function public.claim_daily(p_user uuid, p_rewards integer[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'utc')::date; v_streak integer; v_points integer; v_bal integer;
begin
  select d.streak into v_streak from public.daily_claims d where d.user_id = p_user and d.day = v_today - 1;
  v_streak := coalesce(v_streak, 0) + 1;
  v_points := greatest(0, p_rewards[((v_streak - 1) % array_length(p_rewards, 1)) + 1]);
  insert into public.daily_claims (user_id, day, streak, points) values (p_user, v_today, v_streak, v_points) on conflict do nothing;
  if not found then raise exception 'already_claimed'; end if;
  v_bal := public.meta_points(p_user, v_points, 'reward', 'Daily reward, day ' || v_streak);
  return jsonb_build_object('points', v_points, 'streak', v_streak, 'balance', v_bal);
end $$;

create or replace function public.save_boss(p_user uuid, p_build jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.boss_builds (user_id, build) values (p_user, p_build)
  on conflict (user_id) do update set build = excluded.build, updated_at = now();
$$;

-- ================================================================ rankings, seasons, events
create or replace function public.meta_rankings(p_season integer, p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select row_number() over (order by s.rating desc, s.wins desc, s.xp desc, s.user_id) as rank, s.*
      from public.player_stats s join public.profiles p on p.user_id = s.user_id
     where s.season = p_season and s.matches > 0 and p.banned_at is null
  ), span as (
    select coalesce((select s.starts_at from public.seasons s where s.number = p_season), '-infinity'::timestamptz) as t0,
           coalesce((select s.ends_at from public.seasons s where s.number = p_season), 'infinity'::timestamptz) as t1
  ), teams as (
    select f.*, (select count(*) from public.buildings b where b.owner = f.id and b.world_id = 'prime') as held,
           (select count(*) from (select b.city_id from public.buildings b where b.owner = f.id and b.world_id = 'prime' group by b.city_id having count(*) >= 6) c) as cities,
           (select count(*) from public.faction_members m where m.faction_id = f.id) as members,
           (select count(*) from public.sieges s, span where s.status = 'done' and s.world_id = 'prime' and s.attacker = f.id and s.winner = 'attacker' and s.ended_at between span.t0 and span.t1) as won,
           (select count(*) from public.sieges s, span where s.status = 'done' and s.world_id = 'prime' and s.defender = f.id and s.winner = 'defender' and s.ended_at between span.t0 and span.t1) as defended
      from public.factions f where f.disbanded_at is null
  )
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(jsonb_build_object('rank', r.rank, 'id', r.user_id, 'name', public.meta_name(r.user_id), 'team', (select m.faction_id from public.faction_members m where m.user_id = r.user_id),
        'rating', r.rating, 'wins', r.wins, 'losses', r.losses, 'draws', r.draws, 'captures', r.captures, 'you', r.user_id = p_user) order by r.rank)
        from ranked r where r.rank <= 100 or r.user_id = p_user), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'buildings', t.held, 'cities', t.cities, 'members', t.members, 'won', t.won, 'defended', t.defended,
        'points', t.held * 10 + t.won * 100 + t.defended * 40,
        'you', exists (select 1 from public.faction_members m where m.faction_id = t.id and m.user_id = p_user)) order by t.held * 10 + t.won * 100 + t.defended * 40 desc, t.created_at)
        from (select * from teams order by held * 10 + won * 100 + defended * 40 desc, created_at limit 100) t), '[]'::jsonb));
$$;

create or replace function public.meta_calendar(p_user uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'seasons', coalesce((select jsonb_agg(to_jsonb(s) order by s.number) from public.seasons s), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'claimed', exists (select 1 from public.event_claims c where c.event_id = e.id and c.user_id = p_user),
        'played', p_user is not null and e.starts_at <= now() and exists (select 1 from public.online_matches o where o.created_at between e.starts_at and e.ends_at
                    and (o.attacker_user = p_user or o.defender_user = p_user or o.details -> 'players' @> jsonb_build_array(jsonb_build_object('user', p_user)))))
        order by e.starts_at) from (select * from public.game_events g where g.ends_at > now() - interval '30 days' order by g.starts_at limit 60) e), '[]'::jsonb),
    'maintenance', (select g.value from public.game_settings g where g.key = 'maintenance'));
$$;

-- One reward per event for everybody who played online while it was on. Open for a week after the end.
create or replace function public.claim_event(p_user uuid, p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.game_events%rowtype; v_bal integer;
begin
  select * into e from public.game_events g where g.id = p_event;
  if not found or e.reward_points = 0 or e.starts_at > now() or e.ends_at < now() - interval '7 days' then raise exception 'no_reward'; end if;
  if not exists (select 1 from public.online_matches o where o.created_at between e.starts_at and e.ends_at
      and (o.attacker_user = p_user or o.defender_user = p_user or o.details -> 'players' @> jsonb_build_array(jsonb_build_object('user', p_user)))) then raise exception 'not_played'; end if;
  insert into public.event_claims (event_id, user_id, points) values (p_event, p_user, e.reward_points) on conflict do nothing;
  if not found then raise exception 'already_claimed'; end if;
  v_bal := public.meta_points(p_user, e.reward_points, 'reward', 'Event: ' || e.title);
  return jsonb_build_object('points', e.reward_points, 'balance', v_bal);
end $$;

-- End a season: pay the rewards, tell the winners, and hand out the map again if asked.
create or replace function public.close_season(p_number integer, p_reset_map boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seasons%rowtype; r record; v_points integer; v_paid integer := 0; v_total integer := 0; v_free integer := 0;
begin
  select * into s from public.seasons x where x.number = p_number for update;
  if not found then raise exception 'not_found'; end if;
  if s.closed_at is not null then raise exception 'season_closed'; end if;
  if s.starts_at > now() then raise exception 'season_not_started'; end if;
  for r in select row_number() over (order by p.rating desc, p.wins desc, p.xp desc, p.user_id) as rank, p.user_id, p.rating
             from public.player_stats p join public.profiles q on q.user_id = p.user_id where p.season = p_number and p.matches > 0 and q.banned_at is null loop
    select (x ->> 'points')::integer into v_points from jsonb_array_elements(s.rewards) x where r.rank <= (x ->> 'top')::integer order by (x ->> 'top')::integer limit 1;
    exit when v_points is null;
    perform public.meta_points(r.user_id, v_points, 'reward', 'Season ' || p_number || ', rank ' || r.rank);
    perform public.meta_message(r.user_id, 'reward', 'Inkdom', 'Season ' || p_number || ' is over: you are number ' || r.rank, 'Final rating ' || r.rating || '. Your reward: ' || v_points || ' points.', 'Rankings', '/leaderboard');
    v_paid := v_paid + 1; v_total := v_total + v_points;
  end loop;
  if p_reset_map then
    update public.buildings b set owner = null, captured_by = null, captured_at = null, defence = 1, repair = 100, garrison = 1, shield_until = null where b.world_id = 'prime' and b.owner is not null;
    get diagnostics v_free = row_count;
    update public.sieges x set status = 'expired' where x.status = 'open' and x.world_id = 'prime';
  end if;
  update public.seasons x set closed_at = now(), ends_at = least(x.ends_at, now()) where x.number = p_number;
  return jsonb_build_object('players', v_paid, 'points', v_total, 'buildings', v_free);
end $$;

-- ================================================================ inbox, blocking, reports
create or replace function public.meta_inbox(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unread', (select count(*) from public.messages m where m.user_id = p_user and m.read_at is null),
    'messages', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
        select m.id, m.kind, m.from_name, m.from_user is not null as can_reply, m.subject, m.body, m.action_label, m.action_href, m.read_at, m.created_at
          from public.messages m where m.user_id = p_user order by m.id desc limit 100) x), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', b.blocked, 'name', public.meta_name(b.blocked)) order by b.at) from public.user_blocks b where b.user_id = p_user), '[]'::jsonb));
$$;

create or replace function public.inbox_unread(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$ select count(*)::integer from public.messages m where m.user_id = p_user and m.read_at is null; $$;

-- p_id null = every message.
create or replace function public.inbox_update(p_user uuid, p_action text, p_id bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_action = 'read' then update public.messages m set read_at = now() where m.user_id = p_user and m.read_at is null and (p_id is null or m.id = p_id);
  elsif p_action = 'delete' and p_id is not null then delete from public.messages m where m.user_id = p_user and m.id = p_id;
  else raise exception 'bad_request'; end if;
end $$;

create or replace function public.meta_find_user(p_name text) returns uuid
language sql stable security definer set search_path = '' as $$ select p.user_id from public.profiles p where p.username = lower(trim(p_name)); $$;

-- To a username, or as the answer to a message.
create or replace function public.send_direct(p_user uuid, p_to text, p_reply bigint, p_subject text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to uuid;
begin
  if p_reply is not null then select m.from_user into v_to from public.messages m where m.id = p_reply and m.user_id = p_user;
  else v_to := public.meta_find_user(p_to); end if;
  if v_to is null then raise exception 'player_not_found'; end if;
  if v_to = p_user then raise exception 'not_yourself'; end if;
  -- Blocked players are not told.
  if exists (select 1 from public.user_blocks b where b.user_id = v_to and b.blocked = p_user) then return; end if;
  perform public.meta_message(v_to, 'direct', public.meta_name(p_user), p_subject, p_body, null, null, p_user);
end $$;

-- By name, or the sender of a message.
create or replace function public.set_block(p_user uuid, p_name text, p_message bigint, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_message is not null then select m.from_user into v_id from public.messages m where m.id = p_message and m.user_id = p_user;
  elsif p_name ~ '^[0-9a-f-]{36}$' then v_id := p_name::uuid;
  else v_id := public.meta_find_user(p_name); end if;
  if v_id is null then raise exception 'player_not_found'; end if;
  if v_id = p_user then raise exception 'not_yourself'; end if;
  if p_on then insert into public.user_blocks (user_id, blocked) values (p_user, v_id) on conflict do nothing;
  else delete from public.user_blocks b where b.user_id = p_user and b.blocked = v_id; end if;
end $$;

create or replace function public.file_report(p_user uuid, p_name text, p_reason text, p_details text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_target uuid := public.meta_find_user(p_name);
begin
  if v_target = p_user then raise exception 'not_yourself'; end if;
  insert into public.player_reports (reporter, target_user, target_name, reason, details) values (p_user, v_target, left(trim(p_name), 40), p_reason, p_details) returning id into v_id;
  return v_id;
end $$;

-- ================================================================ teams
create or replace function public.meta_faction_card(f public.factions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'name', f.name, 'tag', f.tag, 'emblem', f.emblem, 'color', f.color, 'secondary', f.secondary, 'motto', f.motto);
$$;

create or replace function public.meta_factions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.meta_faction_card(f) order by f.name), '[]'::jsonb) from public.factions f where f.disbanded_at is null;
$$;

-- Income and upkeep per day. Rates: building, govern_pct, full_bonus, lab_pct, upkeep (per defence level above 1).
-- Buildings 11-20 earn 75 %, later ones 50 %, so big teams grow more slowly.
create or replace function public.faction_income(p_faction uuid, p_rates jsonb) returns table (income integer, upkeep integer, held integer, cities integer)
language sql stable security definer set search_path = '' as $$
  with c as (
    select b.city_id, count(*) as n, sum(b.defence - 1) as levels,
           exists (select 1 from public.city_wonders w where w.city_id = b.city_id and w.type = 'research-lab' and w.built_at is not null) as lab
      from public.buildings b where b.owner = p_faction and b.world_id = 'prime' group by b.city_id
  ), t as (
    select coalesce(sum(n), 0) as n, coalesce(sum(levels), 0) as levels, count(*) filter (where n >= 6) as cities,
           coalesce(sum(n * (p_rates ->> 'building')::numeric * (1 + case when n >= 6 then (p_rates ->> 'govern_pct')::numeric / 100 else 0 end)
             * (1 + case when lab then (p_rates ->> 'lab_pct')::numeric / 100 else 0 end) + case when n >= 10 then (p_rates ->> 'full_bonus')::numeric else 0 end), 0) as raw
      from c
  )
  select floor(t.raw * case when t.n > 10 then (10 + 0.75 * least(10, t.n - 10) + 0.5 * greatest(0, t.n - 20)) / t.n else 1 end)::integer,
         (t.levels * (p_rates ->> 'upkeep')::numeric)::integer, t.n::integer, t.cities::integer from t;
$$;

create or replace function public.meta_team(p_user uuid, p_rates jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid; v_f public.factions%rowtype; v_inc record;
begin
  select m.faction_id into v_id from public.faction_members m where m.user_id = p_user;
  if v_id is null then
    return jsonb_build_object('team', null, 'invites', coalesce((select jsonb_agg(public.meta_faction_card(f) || jsonb_build_object('by', public.meta_name(i.invited_by), 'at', i.created_at,
      'members', (select count(*) from public.faction_members m where m.faction_id = f.id)) order by i.created_at desc)
      from public.faction_invites i join public.factions f on f.id = i.faction_id where i.user_id = p_user and f.disbanded_at is null), '[]'::jsonb));
  end if;
  select * into v_f from public.factions f where f.id = v_id;
  select * into v_inc from public.faction_income(v_id, p_rates);
  return jsonb_build_object('invites', '[]'::jsonb, 'team', jsonb_build_object(
    'faction', public.meta_faction_card(v_f), 'founded_at', v_f.created_at, 'treasury', v_f.treasury,
    'income', v_inc.income, 'upkeep', v_inc.upkeep, 'held', v_inc.held, 'cities', v_inc.cities,
    'roster', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', public.meta_name(m.user_id), 'role', m.role, 'contribution', m.contribution, 'joined_at', m.joined_at, 'you', m.user_id = p_user,
        'character', (select b.build ->> 'character' from public.boss_builds b where b.user_id = m.user_id),
        'xp', coalesce((select s.xp from public.player_stats s where s.season = 0 and s.user_id = m.user_id), 0),
        'rating', coalesce((select s.rating from public.player_stats s where s.season = 0 and s.user_id = m.user_id), 1000),
        'last_match', (select s.updated_at from public.player_stats s where s.season = 0 and s.user_id = m.user_id)) order by public.meta_rank(m.role) desc, m.joined_at)
        from public.faction_members m where m.faction_id = v_id),
    'invited', coalesce((select jsonb_agg(jsonb_build_object('id', i.user_id, 'name', public.meta_name(i.user_id), 'at', i.created_at) order by i.created_at) from public.faction_invites i where i.faction_id = v_id), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (select l.id, l.created_at, l.delta, l.reason, l.by_name from public.faction_ledger l where l.faction_id = v_id order by l.id desc limit 30) x), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (select l.id, l.created_at, l.kind, l.building_id, l.opponent, l.summary, l.points from public.faction_log l where l.faction_id = v_id order by l.id desc limit 30) x), '[]'::jsonb),
    'relations', coalesce((select jsonb_agg(jsonb_build_object('faction', case when r.a = v_id then r.b else r.a end,
        'kind', case when r.expires_at is null or r.expires_at > now() then r.kind end, 'since', r.since, 'expires_at', r.expires_at, 'reputation', r.reputation,
        'pending', r.pending, 'mine', r.proposed_by = v_id) order by r.since desc)
        from public.faction_relations r join public.factions o on o.id = case when r.a = v_id then r.b else r.a end
       where v_id in (r.a, r.b) and o.disbanded_at is null and (r.pending is not null or (r.kind is not null and (r.expires_at is null or r.expires_at > now())))), '[]'::jsonb),
    'sieges', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'building_id', s.building_id, 'building', s.building_name, 'attacker', s.attacker, 'defender', s.defender, 'status', s.status, 'expires_at', s.expires_at) order by s.created_at desc)
        from public.sieges s where s.status in ('open', 'playing') and s.expires_at > now()
         and (v_id in (s.attacker, s.defender) or public.meta_relation(v_id, s.attacker) = 'alliance' or public.meta_relation(v_id, s.defender) = 'alliance')), '[]'::jsonb)));
end $$;

create or replace function public.team_create(p_user uuid, p_name text, p_tag text, p_emblem text, p_color text, p_secondary text, p_motto text, p_cost integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if exists (select 1 from public.faction_members m where m.user_id = p_user) then raise exception 'already_in_team'; end if;
  if p_cost > 0 then perform public.meta_points(p_user, -p_cost, 'team', 'Team created: ' || p_name); end if;
  begin
    insert into public.factions (name, tag, emblem, color, secondary, motto) values (p_name, p_tag, p_emblem, p_color, p_secondary, p_motto) returning id into v_id;
  exception when unique_violation then raise exception 'name_taken'; end;
  insert into public.faction_members (user_id, faction_id, role) values (p_user, v_id, 'founder');
  delete from public.faction_invites i where i.user_id = p_user;
  return v_id;
end $$;

create or replace function public.team_edit(p_user uuid, p_emblem text, p_color text, p_secondary text, p_motto text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4);
begin
  update public.factions f set emblem = p_emblem, color = p_color, secondary = p_secondary, motto = p_motto where f.id = m.faction_id;
end $$;

create or replace function public.team_invite(p_user uuid, p_name text, p_max integer) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 3); v_to uuid := public.meta_find_user(p_name); f public.factions%rowtype;
begin
  if v_to is null then raise exception 'player_not_found'; end if;
  if exists (select 1 from public.faction_members x where x.user_id = v_to) then raise exception 'player_in_team'; end if;
  if (select count(*) from public.faction_members x where x.faction_id = m.faction_id) >= p_max then raise exception 'team_full'; end if;
  if (select count(*) from public.faction_invites i where i.faction_id = m.faction_id) >= 30 then raise exception 'too_many_invites'; end if;
  insert into public.faction_invites (faction_id, user_id, invited_by) values (m.faction_id, v_to, p_user) on conflict do nothing;
  if not found then raise exception 'already_invited'; end if;
  select * into f from public.factions x where x.id = m.faction_id;
  if not exists (select 1 from public.user_blocks b where b.user_id = v_to and b.blocked = p_user) then
    perform public.meta_message(v_to, 'team', f.name, 'You are invited to ' || f.name || ' [' || f.tag || ']', public.meta_name(p_user) || ' invites you to join the team.', 'Answer', '/team');
  end if;
end $$;

create or replace function public.team_cancel_invite(p_user uuid, p_target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 3);
begin
  delete from public.faction_invites i where i.faction_id = m.faction_id and i.user_id = p_target;
end $$;

create or replace function public.team_answer(p_user uuid, p_faction uuid, p_accept boolean, p_max integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- The lock keeps two people from taking the last place.
  perform 1 from public.factions f where f.id = p_faction and f.disbanded_at is null for update;
  if not found then raise exception 'not_found'; end if;
  delete from public.faction_invites i where i.faction_id = p_faction and i.user_id = p_user;
  if not found then raise exception 'not_invited'; end if;
  if not p_accept then return; end if;
  if exists (select 1 from public.faction_members m where m.user_id = p_user) then raise exception 'already_in_team'; end if;
  if (select count(*) from public.faction_members m where m.faction_id = p_faction) >= p_max then raise exception 'team_full'; end if;
  insert into public.faction_members (user_id, faction_id, role) values (p_user, p_faction, 'recruit');
  delete from public.faction_invites i where i.user_id = p_user;
  insert into public.faction_log (faction_id, kind, summary) values (p_faction, 'member', public.meta_name(p_user) || ' joined the team');
end $$;

-- Ends a team: its buildings become free and running sieges are called off.
create or replace function public.team_close(p_faction uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.buildings b set owner = null, captured_by = null, captured_at = null, garrison = 1, shield_until = null where b.owner = p_faction;
  update public.sieges s set status = 'expired' where s.status in ('open', 'playing') and p_faction in (s.attacker, s.defender);
  delete from public.faction_invites i where i.faction_id = p_faction;
  delete from public.faction_relations r where p_faction in (r.a, r.b);
  delete from public.faction_members m where m.faction_id = p_faction;
  update public.factions f set disbanded_at = now(), treasury = 0 where f.id = p_faction;
end $$;

create or replace function public.team_leave(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user);
begin
  if m.role = 'founder' then
    if (select count(*) from public.faction_members x where x.faction_id = m.faction_id) > 1 then raise exception 'founder_must_hand_over'; end if;
    perform public.team_close(m.faction_id);
    return;
  end if;
  delete from public.faction_members x where x.user_id = p_user;
  insert into public.faction_log (faction_id, kind, summary) values (m.faction_id, 'member', public.meta_name(p_user) || ' left the team');
end $$;

create or replace function public.team_disband(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 5);
begin
  perform public.meta_message_team(m.faction_id, 'team', 'Inkdom', 'Your team was disbanded', public.meta_name(p_user) || ' closed the team. Its buildings are free again.');
  perform public.team_close(m.faction_id);
end $$;

-- Roles below your own, for people below your own. Handing over 'founder' makes you co-leader.
create or replace function public.team_set_role(p_user uuid, p_target uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4); t public.faction_members%rowtype;
begin
  select * into t from public.faction_members x where x.user_id = p_target and x.faction_id = m.faction_id for update;
  if not found or p_target = p_user then raise exception 'player_not_found'; end if;
  if p_role = 'founder' then
    if m.role <> 'founder' then raise exception 'no_permission'; end if;
    update public.faction_members x set role = 'co-leader' where x.user_id = p_user;
    update public.faction_members x set role = 'founder' where x.user_id = p_target;
  else
    if public.meta_rank(p_role) = 0 or public.meta_rank(p_role) >= public.meta_rank(m.role) or public.meta_rank(t.role) >= public.meta_rank(m.role) then raise exception 'no_permission'; end if;
    update public.faction_members x set role = p_role where x.user_id = p_target;
  end if;
  perform public.meta_message(p_target, 'team', public.meta_name(p_user), 'Your new role: ' || p_role, 'Your role in the team changed from ' || t.role || ' to ' || p_role || '.', 'Open team', '/team');
end $$;

create or replace function public.team_remove(p_user uuid, p_target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4); t public.faction_members%rowtype;
begin
  select * into t from public.faction_members x where x.user_id = p_target and x.faction_id = m.faction_id;
  if not found or p_target = p_user then raise exception 'player_not_found'; end if;
  if public.meta_rank(t.role) >= public.meta_rank(m.role) then raise exception 'no_permission'; end if;
  delete from public.faction_members x where x.user_id = p_target;
  insert into public.faction_log (faction_id, kind, summary) values (m.faction_id, 'member', public.meta_name(p_target) || ' was removed from the team');
  perform public.meta_message(p_target, 'team', 'Inkdom', 'You were removed from your team', public.meta_name(p_user) || ' removed you from the team.');
end $$;

create or replace function public.team_deposit(p_user uuid, p_points integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user); v_bal integer; v_t integer;
begin
  if p_points < 1 then raise exception 'bad_request'; end if;
  v_bal := public.meta_points(p_user, -p_points, 'team', 'Given to the team treasury');
  v_t := public.meta_treasury(m.faction_id, p_points, 'Member contribution', public.meta_name(p_user));
  update public.faction_members x set contribution = x.contribution + p_points where x.user_id = p_user;
  return jsonb_build_object('balance', v_bal, 'treasury', v_t);
end $$;

-- To every member (team chat in the inbox).
create or replace function public.team_announce(p_user uuid, p_subject text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 3);
begin
  perform public.meta_message_team(m.faction_id, 'team', public.meta_name(p_user), p_subject, p_body, 'Open team', '/team');
end $$;

-- offer-alliance · offer-ceasefire · accept · decline (also withdraws an own offer) · war · peace (ends a war, an alliance or a ceasefire)
create or replace function public.team_diplomacy(p_user uuid, p_other uuid, p_action text, p_ceasefire_days integer, p_cooldown_hours integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.faction_members := public.meta_member(p_user, 4);
  v_me uuid := m.faction_id; v_a uuid := least(v_me, p_other); v_b uuid := greatest(v_me, p_other);
  r public.faction_relations%rowtype; v_kind text; v_mine text; v_other text; v_text text; v_label text;
begin
  if p_other = v_me then raise exception 'not_yourself'; end if;
  select f.name into v_other from public.factions f where f.id = p_other and f.disbanded_at is null;
  if not found then raise exception 'not_found'; end if;
  select f.name into v_mine from public.factions f where f.id = v_me;
  insert into public.faction_relations (a, b, kind) values (v_a, v_b, null) on conflict do nothing;
  select * into r from public.faction_relations x where x.a = v_a and x.b = v_b for update;
  v_kind := case when r.expires_at is null or r.expires_at > now() then r.kind end;

  if p_action in ('offer-alliance', 'offer-ceasefire') then
    if v_kind = 'cooldown' then raise exception 'cooldown'; end if;
    if v_kind = 'alliance' or (v_kind = 'ceasefire' and p_action = 'offer-ceasefire') then raise exception 'already_agreed'; end if;
    if p_action = 'offer-alliance' and v_kind = 'war' then raise exception 'at_war'; end if;
    if r.pending is not null then raise exception 'offer_open'; end if;
    update public.faction_relations x set pending = substr(p_action, 7), proposed_by = v_me where x.a = v_a and x.b = v_b;
    v_text := v_mine || ' offers ' || case when p_action = 'offer-alliance' then 'an alliance' else 'a ceasefire' end; v_label := 'Answer';
  elsif p_action = 'accept' then
    if r.pending is null or r.proposed_by = v_me then raise exception 'no_offer'; end if;
    update public.faction_relations x set kind = r.pending, since = now(), pending = null, proposed_by = null,
      expires_at = case when r.pending = 'ceasefire' then now() + make_interval(days => p_ceasefire_days) end, reputation = least(100, r.reputation + 10) where x.a = v_a and x.b = v_b;
    v_text := v_mine || ' accepted the ' || r.pending;
  elsif p_action = 'decline' then
    if r.pending is null then raise exception 'no_offer'; end if;
    update public.faction_relations x set pending = null, proposed_by = null where x.a = v_a and x.b = v_b;
    v_text := v_mine || case when r.proposed_by = v_me then ' withdrew the offer' else ' declined the offer' end;
  elsif p_action = 'war' then
    if v_kind in ('alliance', 'ceasefire') then raise exception 'end_agreement_first'; end if;
    if v_kind = 'cooldown' then raise exception 'cooldown'; end if;
    if v_kind = 'war' then raise exception 'already_agreed'; end if;
    update public.faction_relations x set kind = 'war', since = now(), expires_at = null, pending = null, proposed_by = null, reputation = greatest(-100, r.reputation - 20) where x.a = v_a and x.b = v_b;
    v_text := v_mine || ' declared war on ' || v_other;
  elsif p_action = 'peace' then
    if v_kind is null or v_kind = 'cooldown' then raise exception 'no_offer'; end if;
    -- Breaking a promise: nothing new, and no attacks, between the two for a while.
    if v_kind in ('alliance', 'ceasefire') then
      update public.faction_relations x set kind = 'cooldown', since = now(), expires_at = now() + make_interval(hours => p_cooldown_hours), pending = null, proposed_by = null, reputation = greatest(-100, r.reputation - 30) where x.a = v_a and x.b = v_b;
      v_text := v_mine || ' ended the ' || v_kind || ' with ' || v_other;
    else
      update public.faction_relations x set kind = null, since = now(), expires_at = null, pending = null, proposed_by = null where x.a = v_a and x.b = v_b;
      v_text := v_mine || ' ended the war with ' || v_other;
    end if;
  else raise exception 'bad_request'; end if;

  insert into public.faction_log (faction_id, kind, opponent, summary) values (v_me, 'diplomacy', p_other, v_text), (p_other, 'diplomacy', v_me, v_text);
  perform public.meta_message_team(p_other, 'diplomacy', v_mine, v_text, 'See Team, Alliances.', coalesce(v_label, 'Alliances'), '/team?tab=alliances');
end $$;

-- ================================================================ territory
-- Pays every full day since the last time, at most a week back. Safe to call as often as you like.
create or replace function public.settle_territory(p_rates jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'utc')::date; v_day date; f record; v_inc record; v_net integer; v_paid integer := 0;
begin
  if exists (select 1 from public.territory_days t where t.day = v_today - 1) then return 0; end if;
  for v_day in select g::date from generate_series(greatest(v_today - 7, coalesce((select max(t.day) + 1 from public.territory_days t), v_today - 1))::timestamp, (v_today - 1)::timestamp, interval '1 day') g loop
    insert into public.territory_days (day) values (v_day) on conflict do nothing;
    continue when not found; -- somebody else is paying this day
    for f in select distinct b.owner from public.buildings b where b.owner is not null and b.world_id = 'prime' and b.captured_at < ((v_day + 1)::timestamp at time zone 'utc') loop
      select * into v_inc from public.faction_income(f.owner, p_rates);
      v_net := greatest(0, v_inc.income - v_inc.upkeep);
      if v_net > 0 then perform public.meta_treasury(f.owner, v_net, 'Territory income ' || to_char(v_day, 'DD Mon') || ' (' || v_inc.held || ' buildings)', 'System'); v_paid := v_paid + v_net; end if;
    end loop;
  end loop;
  return v_paid;
end $$;

create or replace function public.expire_sieges() returns void
language sql security definer set search_path = '' as $$
  update public.sieges s set status = 'expired' where s.status in ('open', 'playing') and s.expires_at < now();
$$;

create or replace function public.meta_can_enter(p_user uuid, p_world text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_world = 'prime' or exists (select 1 from public.world_members m where m.world_id = p_world and m.user_id = p_user);
$$;

-- Everything the map needs of one world. Private worlds only for their members.
create or replace function public.meta_world(p_user uuid, p_world text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'worlds', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'code', w.code, 'members', (select count(*) from public.world_members x where x.world_id = w.id), 'mine', w.owner = p_user) order by w.created_at)
        from public.worlds w join public.world_members m on m.world_id = w.id where m.user_id = p_user), '[]'::jsonb),
    'found', public.meta_can_enter(p_user, p_world),
    'factions', public.meta_factions(),
    'buildings', case when public.meta_can_enter(p_user, p_world) then coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'owner', b.owner, 'captured_by', case when b.captured_by is not null then public.meta_name(b.captured_by) end,
        'captured_at', b.captured_at, 'defence', b.defence, 'repair', b.repair, 'garrison', b.garrison, 'shield_until', b.shield_until)) from public.buildings b where b.world_id = p_world), '[]'::jsonb) else '[]'::jsonb end,
    'wonders', case when public.meta_can_enter(p_user, p_world) then coalesce((select jsonb_agg(to_jsonb(w)) from public.city_wonders w where case when p_world = 'prime' then w.city_id not like 'w%~%' else w.city_id like p_world || '~%' end), '[]'::jsonb) else '[]'::jsonb end,
    'sieges', case when public.meta_can_enter(p_user, p_world) then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'building_id', s.building_id, 'attacker', s.attacker, 'defender', s.defender, 'status', s.status, 'expires_at', s.expires_at, 'muster_until', s.muster_until))
        from public.sieges s where s.world_id = p_world and s.status in ('open', 'playing') and s.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'me', (select jsonb_build_object('faction', m.faction_id, 'role', m.role, 'treasury', f.treasury,
        'allies', coalesce((select jsonb_agg(case when r.a = m.faction_id then r.b else r.a end) from public.faction_relations r where m.faction_id in (r.a, r.b) and r.kind = 'alliance'), '[]'::jsonb))
        from public.faction_members m join public.factions f on f.id = m.faction_id where m.user_id = p_user));
$$;

create or replace function public.meta_history(p_user uuid, p_world text, p_building text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.ended_at desc), '[]'::jsonb) from (
    select s.id, s.ended_at, s.attacker, s.defender, s.winner, s.duration, s.attacker_boss, s.defender_boss from public.sieges s
     where s.building_id = p_building and s.status = 'done' and public.meta_can_enter(p_user, p_world) order by s.ended_at desc limit 20) x;
$$;

create or replace function public.world_create(p_user uuid, p_name text, p_cost integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_code text; v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_hex text;
begin
  if (select count(*) from public.worlds w where w.owner = p_user) >= 3 then raise exception 'too_many_worlds'; end if;
  if p_cost > 0 then perform public.meta_points(p_user, -p_cost, 'spend', 'Private world: ' || p_name); end if;
  v_id := 'w' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  v_hex := replace(gen_random_uuid()::text, '-', '');
  select string_agg(substr(v_chars, 1 + ('x' || substr(v_hex, i * 2 - 1, 2))::bit(8)::integer % 32, 1), '') into v_code from generate_series(1, 8) i;
  insert into public.worlds (id, name, owner, code) values (v_id, p_name, p_user, v_code);
  insert into public.world_members (world_id, user_id) values (v_id, p_user);
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.world_join(p_user uuid, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  select w.id into v_id from public.worlds w where w.code = upper(trim(p_code));
  if not found then raise exception 'world_not_found'; end if;
  if (select count(*) from public.world_members m where m.world_id = v_id) >= 100 then raise exception 'world_full'; end if;
  insert into public.world_members (world_id, user_id) values (v_id, p_user) on conflict do nothing;
  return v_id;
end $$;

-- The owner leaving closes the world for everybody.
create or replace function public.world_leave(p_user uuid, p_world text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.worlds w where w.id = p_world and w.owner = p_user) then
    delete from public.sieges s where s.world_id = p_world;
    delete from public.buildings b where b.world_id = p_world;
    delete from public.city_wonders c where c.city_id like p_world || '~%';
    delete from public.worlds w where w.id = p_world;
  else delete from public.world_members m where m.world_id = p_world and m.user_id = p_user; end if;
end $$;

-- Start a siege. `p_open` = the weekly attack time of the building is running (worked out by the server).
create or replace function public.siege_declare(p_user uuid, p_building text, p_name text, p_world text, p_city text, p_open boolean, p_open_minutes integer, p_muster_seconds integer, p_newcomer_days integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 3); b public.buildings%rowtype; v_id uuid; v_owner public.factions%rowtype; v_mine text; v_rel text;
begin
  if not public.meta_can_enter(p_user, p_world) then raise exception 'not_found'; end if;
  perform public.expire_sieges();
  insert into public.buildings (id, world_id, city_id) values (p_building, p_world, p_city) on conflict do nothing;
  select * into b from public.buildings x where x.id = p_building for update;
  if b.owner = m.faction_id then raise exception 'own_building'; end if;
  if b.shield_until > now() then raise exception 'shielded'; end if;
  if exists (select 1 from public.game_events e where e.truce and now() between e.starts_at and e.ends_at and (e.city_id is null or e.city_id = p_city)) then raise exception 'truce'; end if;
  if b.owner is not null then
    if not p_open then raise exception 'window_closed'; end if;
    select * into v_owner from public.factions f where f.id = b.owner;
    v_rel := public.meta_relation(m.faction_id, b.owner);
    if v_rel in ('alliance', 'ceasefire', 'cooldown') then raise exception 'agreement'; end if;
    if p_world = 'prime' and v_owner.created_at > now() - make_interval(days => p_newcomer_days) and (select count(*) from public.buildings x where x.owner = b.owner and x.world_id = 'prime') <= 2 then raise exception 'newcomers'; end if;
  end if;
  if exists (select 1 from public.sieges s where s.building_id = p_building and s.attacker = m.faction_id and s.status = 'done' and s.winner = 'defender' and s.ended_at > now() - interval '30 minutes') then raise exception 'too_soon'; end if;
  begin
    insert into public.sieges (building_id, building_name, world_id, city_id, attacker, defender, declared_by, muster_until, expires_at)
    values (p_building, p_name, p_world, p_city, m.faction_id, b.owner, p_user, now() + make_interval(secs => case when b.owner is null then 0 else p_muster_seconds end), now() + make_interval(mins => p_open_minutes))
    returning id into v_id;
  exception when unique_violation then raise exception 'siege_running'; end;
  select f.name into v_mine from public.factions f where f.id = m.faction_id;
  perform public.meta_message_team(m.faction_id, 'siege', 'War room', 'Attack on ' || p_name, public.meta_name(p_user) || ' started a siege. Join within ' || p_open_minutes || ' minutes.', 'Join the attack', '/online?siege=' || v_id);
  if b.owner is not null then
    perform public.meta_message_team(b.owner, 'siege', 'War room', p_name || ' is under attack', v_mine || ' attacks your building. Without you the computer defends it.', 'Defend it', '/online?siege=' || v_id);
  end if;
  return v_id;
end $$;

-- What the game server needs to seat somebody. Members and their allies may take part.
create or replace function public.siege_ticket(p_siege uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.sieges%rowtype; b public.buildings%rowtype; v_team uuid; v_side text;
begin
  perform public.expire_sieges();
  select * into s from public.sieges x where x.id = p_siege;
  if not found or s.status not in ('open', 'playing') then raise exception 'siege_over'; end if;
  select m.faction_id into v_team from public.faction_members m where m.user_id = p_user;
  v_side := case
    when v_team = s.attacker then 'ATTACKER' when v_team = s.defender then 'DEFENDER'
    when public.meta_relation(v_team, s.attacker) = 'alliance' and coalesce(public.meta_relation(v_team, s.defender), '') <> 'alliance' then 'ATTACKER'
    when public.meta_relation(v_team, s.defender) = 'alliance' and coalesce(public.meta_relation(v_team, s.attacker), '') <> 'alliance' then 'DEFENDER' end;
  if v_side is null then raise exception 'not_your_siege'; end if;
  select * into b from public.buildings x where x.id = s.building_id;
  return jsonb_build_object('id', s.id, 'building_id', s.building_id, 'building', s.building_name, 'city_id', s.city_id, 'side', v_side, 'owned', s.defender is not null,
    'attacker', (select f.name from public.factions f where f.id = s.attacker), 'defender', (select f.name from public.factions f where f.id = s.defender),
    'defence', b.defence, 'repair', b.repair, 'garrison', b.garrison, 'muster_until', s.muster_until,
    'tower', exists (select 1 from public.city_wonders w where w.city_id = s.city_id and w.type = 'command-tower' and w.built_at is not null));
end $$;

create or replace function public.siege_start(p_siege uuid, p_minutes integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.sieges s set status = 'playing', expires_at = now() + make_interval(mins => p_minutes) where s.id = p_siege and s.status = 'open' and s.expires_at > now();
  return found;
end $$;

-- The result, from the game server only. Counts once; the owner changes only here (and in the admin panel).
create or replace function public.siege_finish(p_siege uuid, p_winner text, p_seconds integer, p_attacker_boss text, p_defender_boss text, p_capture integer, p_defend integer, p_shield_hours integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s public.sieges%rowtype; v_att text; v_def text; v_took boolean := p_winner = 'attacker'; v_prize integer; v_href text;
begin
  update public.sieges x set status = 'done', winner = p_winner, ended_at = now(), duration = p_seconds, attacker_boss = left(p_attacker_boss, 40), defender_boss = left(p_defender_boss, 40)
   where x.id = p_siege and x.status = 'playing' returning * into s;
  if not found then return false; end if;
  select f.name into v_att from public.factions f where f.id = s.attacker;
  select f.name into v_def from public.factions f where f.id = s.defender;
  v_href := '/world/building/' || s.building_id;
  if v_took then
    update public.buildings b set owner = s.attacker, captured_by = s.declared_by, captured_at = now(), defence = greatest(1, b.defence / 2), repair = greatest(20, b.repair - 30), garrison = 1,
      shield_until = now() + make_interval(hours => p_shield_hours) where b.id = s.building_id;
  else
    update public.buildings b set repair = greatest(0, b.repair - 15) where b.id = s.building_id;
  end if;
  -- Private worlds are for fun: no points.
  v_prize := case when s.world_id <> 'prime' or s.defender is null then 0 when v_took then p_capture else p_defend end;
  if v_prize > 0 then perform public.meta_treasury(case when v_took then s.attacker else s.defender end, v_prize, case when v_took then 'Captured ' else 'Defended ' end || s.building_name, 'System'); end if;
  insert into public.faction_log (faction_id, kind, building_id, opponent, summary, points) values
    (s.attacker, case when v_took then 'siege-won' else 'siege-lost' end, s.building_id, s.defender, case when v_took then 'Captured ' else 'Failed to take ' end || s.building_name || coalesce(' from ' || v_def, ''), case when v_took then v_prize else 0 end);
  perform public.meta_message_team(s.attacker, 'siege', 'War room', case when v_took then 'Building captured: ' else 'Attack failed: ' end || s.building_name,
    case when v_took then 'The building is yours' || case when v_prize > 0 then ' and the treasury got ' || v_prize || ' points' else '' end || '. Nobody can attack it for ' || p_shield_hours || ' hours.' else 'The defenders held the roof. You can try again in 30 minutes.' end, 'View building', v_href);
  if s.defender is not null then
    insert into public.faction_log (faction_id, kind, building_id, opponent, summary, points) values
      (s.defender, case when v_took then 'building-lost' else 'defended' end, s.building_id, s.attacker, case when v_took then 'Lost ' || s.building_name || ' to ' else 'Held ' || s.building_name || ' against ' end || v_att, case when v_took then 0 else v_prize end);
    perform public.meta_message_team(s.defender, 'siege', 'War room', case when v_took then 'Building lost: ' else 'Building defended: ' end || s.building_name, v_att || case when v_took then ' captured it.' else ' was beaten back.' end, 'View building', v_href);
  end if;
  return true;
end $$;

-- upgrade (defence +1) · repair (to 100) · garrison (+1) · shield (generator, once a week). The price is worked out by the server.
create or replace function public.building_work(p_user uuid, p_building text, p_action text, p_cost integer, p_expect integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4); b public.buildings%rowtype; v_by text := public.meta_name(p_user);
begin
  select * into b from public.buildings x where x.id = p_building for update;
  if not found or b.owner is distinct from m.faction_id then raise exception 'not_your_building'; end if;
  if exists (select 1 from public.sieges s where s.building_id = p_building and s.status in ('open', 'playing') and s.expires_at > now()) then raise exception 'siege_running'; end if;
  -- `p_expect` = the value the price was made for; somebody else may have been faster.
  if p_expect is distinct from (case p_action when 'upgrade' then b.defence when 'repair' then b.repair when 'garrison' then b.garrison else p_expect end) then raise exception 'changed'; end if;
  if p_action = 'upgrade' then
    if b.defence >= 10 then raise exception 'at_maximum'; end if;
    update public.buildings x set defence = x.defence + 1 where x.id = p_building;
  elsif p_action = 'repair' then
    if b.repair >= 100 then raise exception 'at_maximum'; end if;
    update public.buildings x set repair = 100 where x.id = p_building;
  elsif p_action = 'garrison' then
    if b.garrison >= 3 then raise exception 'at_maximum'; end if;
    update public.buildings x set garrison = x.garrison + 1 where x.id = p_building;
  elsif p_action = 'shield' then
    update public.city_wonders w set used_at = now() where w.city_id = b.city_id and w.type = 'shield-generator' and w.built_at is not null and (w.used_at is null or w.used_at < now() - interval '7 days');
    if not found then raise exception 'shield_not_ready'; end if;
    if (select count(*) from public.buildings x where x.city_id = b.city_id and x.owner = m.faction_id) < 6 then raise exception 'not_governing'; end if;
    update public.buildings x set shield_until = greatest(coalesce(x.shield_until, now()), now() + interval '24 hours') where x.id = p_building;
  else raise exception 'bad_request'; end if;
  return jsonb_build_object('treasury', case when p_cost > 0 then public.meta_treasury(m.faction_id, -p_cost, case p_action when 'upgrade' then 'Defence upgrade' when 'repair' then 'Repairs' else 'Garrison bot' end, v_by) else (select f.treasury from public.factions f where f.id = m.faction_id) end);
end $$;

-- The team governing a capital pays for its wonders, in parts if it likes.
create or replace function public.wonder_fund(p_user uuid, p_city text, p_type text, p_points integer, p_goal integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4); w public.city_wonders%rowtype; v_pay integer; v_t integer;
begin
  if p_points < 1 then raise exception 'bad_request'; end if;
  if (select count(*) from public.buildings b where b.city_id = p_city and b.owner = m.faction_id) < 6 then raise exception 'not_governing'; end if;
  insert into public.city_wonders (city_id, type) values (p_city, p_type) on conflict do nothing;
  select * into w from public.city_wonders x where x.city_id = p_city and x.type = p_type for update;
  if w.built_at is not null then raise exception 'at_maximum'; end if;
  v_pay := least(p_points, greatest(0, p_goal - w.progress));
  v_t := public.meta_treasury(m.faction_id, -v_pay, 'City wonder', public.meta_name(p_user));
  update public.city_wonders x set progress = x.progress + v_pay, built_at = case when x.progress + v_pay >= p_goal then now() end where x.city_id = p_city and x.type = p_type;
  return jsonb_build_object('treasury', v_t, 'progress', w.progress + v_pay, 'built', w.progress + v_pay >= p_goal);
end $$;

-- ================================================================ admin panel
create or replace function public.admin_message(p_user uuid, p_subject text, p_body text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  -- Without a player: everybody.
  insert into public.messages (user_id, kind, from_name, subject, body) select p.user_id, 'system', 'Inkdom', p_subject, p_body from public.profiles p where p_user is null or p.user_id = p_user;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_reports(p_status text, p_from integer, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', (select count(*) from public.player_reports r where p_status is null or r.status = p_status),
    'open', (select count(*) from public.player_reports r where r.status = 'open'),
    'reports', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('reporter_name', case when x.reporter is not null then public.meta_name(x.reporter) end,
        'others', (select count(*) from public.player_reports o where o.target_user = x.target_user and o.id <> x.id)) order by x.id desc)
        from (select * from public.player_reports r where p_status is null or r.status = p_status order by r.id desc offset p_from limit p_limit) x), '[]'::jsonb));
$$;

create or replace function public.admin_teams(p_q text, p_from integer, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select * from public.factions f where f.disbanded_at is null and (p_q = '' or strpos(lower(f.name), lower(p_q)) > 0 or f.tag = upper(p_q)))
  select jsonb_build_object('total', (select count(*) from t), 'teams', coalesce((select jsonb_agg(public.meta_faction_card(f.*::public.factions) || jsonb_build_object('treasury', f.treasury, 'created_at', f.created_at,
      'members', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', public.meta_name(m.user_id), 'role', m.role) order by public.meta_rank(m.role) desc) from public.faction_members m where m.faction_id = f.id),
      'buildings', (select count(*) from public.buildings b where b.owner = f.id)) order by f.created_at desc)
      from (select * from t order by t.created_at desc offset p_from limit p_limit) f), '[]'::jsonb));
$$;

create or replace function public.admin_team(p_faction uuid, p_action text, p_name text, p_tag text, p_delta integer, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.factions f where f.id = p_faction and f.disbanded_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p_action = 'rename' then
    begin update public.factions f set name = p_name, tag = p_tag where f.id = p_faction; exception when unique_violation then raise exception 'name_taken'; end;
  elsif p_action = 'treasury' then perform public.meta_treasury(p_faction, p_delta, p_note, 'Inkdom');
  elsif p_action = 'disband' then
    perform public.meta_message_team(p_faction, 'team', 'Inkdom', 'Your team was closed', p_note);
    perform public.team_close(p_faction);
  else raise exception 'bad_request'; end if;
end $$;

create or replace function public.admin_building(p_building text, p_world text, p_city text, p_owner uuid, p_defence integer, p_repair integer, p_garrison integer, p_shield_hours integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_owner is not null and not exists (select 1 from public.factions f where f.id = p_owner and f.disbanded_at is null) then raise exception 'not_found'; end if;
  insert into public.buildings (id, world_id, city_id) values (p_building, p_world, p_city) on conflict do nothing;
  update public.sieges s set status = 'expired' where s.building_id = p_building and s.status in ('open', 'playing');
  update public.buildings b set captured_at = case when p_owner is null then null when b.owner is distinct from p_owner then now() else b.captured_at end,
    captured_by = case when b.owner is distinct from p_owner then null else b.captured_by end, owner = p_owner, defence = p_defence, repair = p_repair, garrison = p_garrison,
    shield_until = case when p_shield_hours > 0 then now() + make_interval(hours => p_shield_hours) end where b.id = p_building;
end $$;

-- ================================================================ only the server may run these
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'meta_name', 'meta_message', 'meta_message_team', 'meta_points', 'meta_treasury', 'meta_rank', 'meta_member', 'meta_season', 'meta_relation', 'meta_setting', 'rate_hit', 'apply_match_stats', 'online_match_saved',
    'meta_me', 'claim_daily', 'save_boss', 'meta_rankings', 'meta_calendar', 'claim_event', 'close_season', 'meta_inbox', 'inbox_unread', 'inbox_update', 'meta_find_user', 'send_direct', 'set_block', 'file_report',
    'meta_faction_card', 'meta_factions', 'faction_income', 'meta_team', 'team_create', 'team_edit', 'team_invite', 'team_cancel_invite', 'team_answer', 'team_close', 'team_leave', 'team_disband', 'team_set_role',
    'team_remove', 'team_deposit', 'team_announce', 'team_diplomacy', 'settle_territory', 'expire_sieges', 'meta_can_enter', 'meta_world', 'meta_history', 'world_create', 'world_join', 'world_leave',
    'siege_declare', 'siege_ticket', 'siege_start', 'siege_finish', 'building_work', 'wonder_fund', 'admin_message', 'admin_reports', 'admin_teams', 'admin_team', 'admin_building') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ================================================================ start values
-- The first season runs for 90 days; the admin panel can change it.
insert into public.seasons (number, name, theme, starts_at, ends_at, rewards)
select 1, 'First Draft', 'The founding war', now(), now() + interval '90 days', '[{"top": 1, "points": 500}, {"top": 3, "points": 300}, {"top": 10, "points": 150}, {"top": 50, "points": 50}]'::jsonb
 where not exists (select 1 from public.seasons);

-- Statistics of the matches played so far (only when there are none yet).
do $$
declare m public.online_matches%rowtype;
begin
  if exists (select 1 from public.player_stats) then return; end if;
  for m in select * from public.online_matches o order by o.created_at loop perform public.apply_match_stats(m); end loop;
end $$;

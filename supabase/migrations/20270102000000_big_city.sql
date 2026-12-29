-- Stikaboom: one big city with 30 buildings instead of twelve cities with ten (src/meta/world.ts, cityMap.ts).
-- A team governs a city from 16 buildings and has full control with all 30. Requires 20261228000000_meta_game.sql.
-- Runs once: it also frees the buildings of the eleven cities that are no longer on the map.
create or replace function public.city_govern() returns integer language sql immutable set search_path = '' as 'select 16';
create or replace function public.city_full() returns integer language sql immutable set search_path = '' as 'select 30';

update public.sieges set status = 'expired' where world_id = 'prime' and city_id <> 'quillport' and status in ('open', 'playing');
update public.buildings set owner = null, captured_by = null, captured_at = null, shield_until = null where world_id = 'prime' and city_id <> 'quillport' and owner is not null;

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
           (select count(*) from (select b.city_id from public.buildings b where b.owner = f.id and b.world_id = 'prime' group by b.city_id having count(*) >= public.city_govern()) c) as cities,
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

create or replace function public.faction_income(p_faction uuid, p_rates jsonb) returns table (income integer, upkeep integer, held integer, cities integer)
language sql stable security definer set search_path = '' as $$
  with c as (
    select b.city_id, count(*) as n, sum(b.defence - 1) as levels,
           exists (select 1 from public.city_wonders w where w.city_id = b.city_id and w.type = 'research-lab' and w.built_at is not null) as lab
      from public.buildings b where b.owner = p_faction and b.world_id = 'prime' group by b.city_id
  ), t as (
    select coalesce(sum(n), 0) as n, coalesce(sum(levels), 0) as levels, count(*) filter (where n >= public.city_govern()) as cities,
           coalesce(sum(n * (p_rates ->> 'building')::numeric * (1 + case when n >= public.city_govern() then (p_rates ->> 'govern_pct')::numeric / 100 else 0 end)
             * (1 + case when lab then (p_rates ->> 'lab_pct')::numeric / 100 else 0 end) + case when n >= public.city_full() then (p_rates ->> 'full_bonus')::numeric else 0 end), 0) as raw
      from c
  )
  select floor(t.raw * case when t.n > 10 then (10 + 0.75 * least(10, t.n - 10) + 0.5 * greatest(0, t.n - 20)) / t.n else 1 end)::integer,
         (t.levels * (p_rates ->> 'upkeep')::numeric)::integer, t.n::integer, t.cities::integer from t;
$$;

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
    if (select count(*) from public.buildings x where x.city_id = b.city_id and x.owner = m.faction_id) < public.city_govern() then raise exception 'not_governing'; end if;
    update public.buildings x set shield_until = greatest(coalesce(x.shield_until, now()), now() + interval '24 hours') where x.id = p_building;
  else raise exception 'bad_request'; end if;
  return jsonb_build_object('treasury', case when p_cost > 0 then public.meta_treasury(m.faction_id, -p_cost, case p_action when 'upgrade' then 'Defence upgrade' when 'repair' then 'Repairs' else 'Garrison bot' end, v_by) else (select f.treasury from public.factions f where f.id = m.faction_id) end);
end $$;

create or replace function public.wonder_fund(p_user uuid, p_city text, p_type text, p_points integer, p_goal integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.faction_members := public.meta_member(p_user, 4); w public.city_wonders%rowtype; v_pay integer; v_t integer;
begin
  if p_points < 1 then raise exception 'bad_request'; end if;
  if (select count(*) from public.buildings b where b.city_id = p_city and b.owner = m.faction_id) < public.city_govern() then raise exception 'not_governing'; end if;
  insert into public.city_wonders (city_id, type) values (p_city, p_type) on conflict do nothing;
  select * into w from public.city_wonders x where x.city_id = p_city and x.type = p_type for update;
  if w.built_at is not null then raise exception 'at_maximum'; end if;
  v_pay := least(p_points, greatest(0, p_goal - w.progress));
  v_t := public.meta_treasury(m.faction_id, -v_pay, 'City wonder', public.meta_name(p_user));
  update public.city_wonders x set progress = x.progress + v_pay, built_at = case when x.progress + v_pay >= p_goal then now() end where x.city_id = p_city and x.type = p_type;
  return jsonb_build_object('treasury', v_t, 'progress', w.progress + v_pay, 'built', w.progress + v_pay >= p_goal);
end $$;

revoke all on function public.city_govern() from public, anon, authenticated;
revoke all on function public.city_full() from public, anon, authenticated;
grant execute on function public.city_govern() to service_role;
grant execute on function public.city_full() to service_role;

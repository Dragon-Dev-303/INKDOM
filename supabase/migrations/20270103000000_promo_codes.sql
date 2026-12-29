-- Stikaboom: promo codes for promoters (Admin → Promo codes). A promoter shares /?ref=CODE or the code
-- itself. The game counts visitors, new players, their purchases and the commission; the promoter is paid
-- outside the game. A code can also give new players points.
-- Friends' invite codes (20261229000000_referrals.sql) keep working next to it; a new player counts for one
-- of the two, never both.
-- Requires 20261230000000_first_purchase_bonus.sql. Safe to run twice. Server-only like everything there.

create table if not exists public.promo_codes (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9]{3,16}$'),
  promoter   text not null check (char_length(promoter) between 2 and 60),
  percent    integer not null default 50 check (percent between 0 and 100),
  -- 0 = only the first purchase of a player; otherwise every purchase in the first N months after joining.
  months     integer not null default 0 check (months between 0 and 60),
  -- Points for a new player who uses the code, once the email is confirmed.
  gift       integer not null default 0 check (gift between 0 and 5000),
  -- Off = brings no new players; players who already joined with it still count.
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Visitors per day (UTC). One browser counts once a day.
create table if not exists public.promo_visits (
  code_id uuid not null references public.promo_codes (id) on delete cascade,
  day     date not null,
  visits  integer not null default 0,
  primary key (code_id, day)
);

create table if not exists public.promo_members (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code_id     uuid not null references public.promo_codes (id),
  created_at  timestamptz not null default now(),
  gift_points integer not null default 0,
  gift_at     timestamptz
);
create index if not exists promo_members_code_idx on public.promo_members (code_id, created_at desc);

-- One row per purchase that counts for the promoter. The commission is information: the promoter is paid outside the game.
create table if not exists public.promo_commissions (
  id           uuid primary key default gen_random_uuid(),
  code_id      uuid not null references public.promo_codes (id),
  payment_id   uuid unique references public.payments (id) on delete set null,
  user_id      uuid references auth.users (id) on delete set null,
  amount_cents integer not null,
  percent      integer not null,
  cents        integer not null check (cents >= 0),
  refunded     boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists promo_commissions_code_idx on public.promo_commissions (code_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['promo_codes', 'promo_visits', 'promo_members', 'promo_commissions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- What a code is: {kind: promo | friend | null, gift}. `p_visit` counts a visitor of the promoter's link.
create or replace function public.promo_look(p_code text, p_visit boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.promo_codes%rowtype; v_code text := upper(trim(p_code));
begin
  select * into c from public.promo_codes x where x.code = v_code and x.active;
  if found then
    if p_visit then
      insert into public.promo_visits as v (code_id, day, visits) values (c.id, (now() at time zone 'utc')::date, 1)
      on conflict (code_id, day) do update set visits = v.visits + 1;
    end if;
    return jsonb_build_object('kind', 'promo', 'gift', c.gift);
  end if;
  return jsonb_build_object('kind', case when exists (select 1 from public.referral_codes f where f.code = v_code) then 'friend' end, 'gift', 0);
end $$;

-- The points of the code, once, after the email is confirmed.
create or replace function public.promo_gift(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_code text; v_gift integer;
begin
  select c.code, c.gift into v_code, v_gift from public.promo_members m join public.promo_codes c on c.id = m.code_id
   where m.user_id = p_user and m.gift_at is null for update of m;
  if not found or v_gift < 1 or not exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null) then return; end if;
  update public.promo_members m set gift_at = now(), gift_points = v_gift where m.user_id = p_user;
  perform public.meta_points(p_user, v_gift, 'reward', 'Promo code ' || v_code);
  perform public.meta_message(p_user, 'reward', 'Stikaboom', 'Promo code ' || v_code || ': ' || v_gift || ' points', 'Welcome! The points are in your wallet.', 'Open the shop', '/shop');
end $$;

-- As before for friends' codes; promo codes are looked up first.
create or replace function public.referral_claim(p_user uuid, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_from uuid; v_born timestamptz; c public.promo_codes%rowtype; v_code text := upper(trim(p_code)); v_promo boolean;
begin
  -- Two codes at the same moment: one after the other, so only the first counts.
  perform pg_advisory_xact_lock(hashtext('referral_claim:' || p_user));
  if exists (select 1 from public.referrals r where r.user_id = p_user) or exists (select 1 from public.promo_members m where m.user_id = p_user) then return false; end if;
  select u.created_at into v_born from auth.users u where u.id = p_user;
  select * into c from public.promo_codes x where x.code = v_code and x.active;
  v_promo := found;
  if not v_promo then
    select f.user_id into v_from from public.referral_codes f where f.code = v_code;
    if not found then raise exception 'code_unknown'; end if;
    if v_from = p_user then raise exception 'own_code'; end if;
    if v_born <= (select u.created_at from auth.users u where u.id = v_from) then raise exception 'not_new'; end if;
  end if;
  if v_born < now() - interval '7 days'
     or exists (select 1 from public.payments y where y.user_id = p_user and y.status in ('paid', 'refunded')) then raise exception 'not_new'; end if;
  if v_promo then
    insert into public.promo_members (user_id, code_id) values (p_user, c.id);
    perform public.promo_gift(p_user);
  else
    insert into public.referrals (user_id, referrer) values (p_user, v_from);
  end if;
  return true;
end $$;

-- The confirmation link was opened. A problem here must never stop the confirmation.
create or replace function public.promo_on_confirm() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin perform public.promo_gift(new.id);
  exception when others then raise warning 'promo gift of % failed: %', new.id, sqlerrm; end;
  return new;
end $$;
drop trigger if exists on_auth_user_promo_gift on auth.users;
create trigger on_auth_user_promo_gift after update of email_confirmed_at on auth.users for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function public.promo_on_confirm();

-- A payment was paid or refunded. Runs inside that change, so it happens exactly once for every provider.
create or replace function public.promo_payment(y public.payments) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.promo_codes%rowtype; v_joined timestamptz; v_code uuid;
begin
  if y.status = 'paid' then
    -- Two payments arriving together wait for each other here, so only one of them is the first.
    select m.created_at, m.code_id into v_joined, v_code from public.promo_members m where m.user_id = y.user_id for update;
    if not found then return; end if;
    select * into c from public.promo_codes x where x.id = v_code;
    if c.percent < 1 then return; end if;
    if c.months = 0 and exists (select 1 from public.payments o where o.user_id = y.user_id and o.id <> y.id and o.status in ('paid', 'refunded')) then return; end if;
    if c.months > 0 and now() >= v_joined + make_interval(months => c.months) then return; end if;
    insert into public.promo_commissions (code_id, payment_id, user_id, amount_cents, percent, cents)
    values (c.id, y.id, y.user_id, y.amount_cents, c.percent, y.amount_cents::bigint * c.percent / 100)
    on conflict (payment_id) do nothing;
  elsif y.status = 'refunded' then
    update public.promo_commissions x set refunded = true where x.payment_id = y.id;
  end if;
end $$;

-- A problem with the commission must never cost the buyer their points.
create or replace function public.promo_on_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin perform public.promo_payment(new);
  exception when others then raise warning 'commission for payment % failed: %', new.id, sqlerrm; end;
  return new;
end $$;
drop trigger if exists on_payment_promo on public.payments;
create trigger on_payment_promo after update of status on public.payments for each row when (old.status is distinct from new.status) execute function public.promo_on_payment();

-- As before, plus the promo code this player joined with.
create or replace function public.meta_friends(p_user uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('code', public.referral_code(p_user),
    'payout', (select c.payout from public.referral_codes c where c.user_id = p_user),
    'invited_by', (select public.meta_name(r.referrer) from public.referrals r where r.user_id = p_user),
    'promo', (select c.code from public.promo_members m join public.promo_codes c on c.id = m.code_id where m.user_id = p_user),
    'points', (select coalesce(sum(r.points), 0) from public.referrals r where r.referrer = p_user and r.status = 'paid'),
    'cents_sent', (select coalesce(sum(r.cents), 0) from public.referrals r where r.referrer = p_user and r.status = 'sent'),
    'cents_owed', (select coalesce(sum(r.cents), 0) from public.referrals r where r.referrer = p_user and r.status = 'owed'),
    'total', (select count(*) from public.referrals r where r.referrer = p_user),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('name', public.meta_name(x.user_id), 'at', x.created_at, 'status', x.status, 'points', x.points, 'cents', x.cents, 'due_at', x.due_at) order by x.created_at desc)
      from (select * from public.referrals r where r.referrer = p_user order by r.created_at desc limit 100) x), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------- admin
-- Every code with its results in the last `p_days` days (null = all time).
create or replace function public.admin_promos(p_days integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with span as (select case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end as since)
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object(
      'visits', (select coalesce(sum(v.visits), 0) from public.promo_visits v where v.code_id = c.id and (p_days is null or v.day > (now() at time zone 'utc')::date - p_days)),
      'joined', (select count(*) from public.promo_members m where m.code_id = c.id and m.created_at >= span.since),
      'gifts', (select coalesce(sum(m.gift_points), 0) from public.promo_members m where m.code_id = c.id and m.gift_at >= span.since),
      'buyers', pay.buyers, 'revenue', pay.revenue,
      'commission', (select coalesce(sum(x.cents), 0) from public.promo_commissions x where x.code_id = c.id and not x.refunded and x.created_at >= span.since)) order by c.active desc, c.created_at desc), '[]'::jsonb)
    from public.promo_codes c cross join span
    cross join lateral (select count(distinct y.user_id) as buyers, coalesce(sum(y.amount_cents), 0) as revenue
      from public.promo_members m join public.payments y on y.user_id = m.user_id and y.status = 'paid' and y.paid_at >= span.since where m.code_id = c.id) pay;
$$;

-- The newest players and purchases of one code.
create or replace function public.admin_promo(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'purchases', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('name', public.meta_name(x.user_id)) order by x.created_at desc)
      from (select * from public.promo_commissions z where z.code_id = p_id order by z.created_at desc limit 100) x), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', public.meta_name(x.user_id), 'at', x.created_at, 'gift', x.gift_points,
        'confirmed', (select u.email_confirmed_at is not null from auth.users u where u.id = x.user_id), 'country', (select p.country from public.profiles p where p.user_id = x.user_id),
        'spent', (select coalesce(sum(y.amount_cents), 0) from public.payments y where y.user_id = x.user_id and y.status = 'paid')) order by x.created_at desc)
      from (select * from public.promo_members z where z.code_id = p_id order by z.created_at desc limit 100) x), '[]'::jsonb));
$$;

-- New code (p_id null) or new terms. The code itself never changes: links with it are already out there.
create or replace function public.admin_promo_save(p_id uuid, p_code text, p_promoter text, p_percent integer, p_months integer, p_gift integer, p_active boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if p_id is null then
    if exists (select 1 from public.referral_codes f where f.code = p_code) then raise exception 'code_taken'; end if;
    insert into public.promo_codes (code, promoter, percent, months, gift, active)
    values (p_code, p_promoter, p_percent, p_months, p_gift, p_active) on conflict (code) do nothing returning code into v_code;
    if not found then raise exception 'code_taken'; end if;
  else
    update public.promo_codes c set promoter = p_promoter, percent = p_percent, months = p_months, gift = p_gift, active = p_active
     where c.id = p_id returning c.code into v_code;
    if not found then raise exception 'not_found'; end if;
  end if;
  return v_code;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'promo_look', 'promo_gift', 'referral_claim', 'promo_on_confirm', 'promo_payment', 'promo_on_payment', 'meta_friends',
    'admin_promos', 'admin_promo', 'admin_promo_save') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

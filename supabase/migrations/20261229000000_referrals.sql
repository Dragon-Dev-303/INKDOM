-- Inkdom: invite friends. The first real-money purchase of an invited new member pays the person who
-- invited them a share of it (Admin → Economy: referralPct, referralCash, referralHoldDays).
-- Requires 20261228000000_meta_game.sql. Safe to run twice. Server-only like everything there.

create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code    text not null unique check (code ~ '^[A-Z2-9]{8}$'),
  -- PayPal address for rewards in money; only the player and the admins see it.
  payout  text check (char_length(payout) <= 254)
);

-- One row per invited member. joined → paid (points) | owed → sent (money) | cancelled (refund, suspended).
create table if not exists public.referrals (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  referrer   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  status     text not null default 'joined' check (status in ('joined', 'paid', 'owed', 'sent', 'cancelled')),
  payment_id uuid unique references public.payments (id) on delete set null,
  percent    integer check (percent between 1 and 100),
  points     integer not null default 0 check (points >= 0),
  cents      integer not null default 0 check (cents >= 0),
  bought_at  timestamptz,
  -- Money is sent after this, when a refund has become unlikely.
  due_at     timestamptz,
  settled_at timestamptz,
  note       text check (char_length(note) <= 200),
  check (user_id <> referrer)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer, created_at desc);
create index if not exists referrals_status_idx on public.referrals (status, due_at);

do $$
declare t text;
begin
  foreach t in array array['referral_codes', 'referrals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- The player's own code, made on first use.
create or replace function public.referral_code(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text; v_hex text; v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  loop
    select c.code into v_code from public.referral_codes c where c.user_id = p_user;
    if found then return v_code; end if;
    v_hex := replace(gen_random_uuid()::text, '-', '');
    select string_agg(substr(v_chars, 1 + ('x' || substr(v_hex, i * 2 - 1, 2))::bit(8)::integer % 32, 1), '') into v_code from generate_series(1, 8) i;
    insert into public.referral_codes (user_id, code) values (p_user, v_code) on conflict do nothing;
  end loop;
end $$;

-- Only new members who have not bought anything, once, and never with their own code.
create or replace function public.referral_claim(p_user uuid, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_from uuid; v_born timestamptz;
begin
  if exists (select 1 from public.referrals r where r.user_id = p_user) then return false; end if;
  select c.user_id into v_from from public.referral_codes c where c.code = upper(trim(p_code));
  if not found then raise exception 'code_unknown'; end if;
  if v_from = p_user then raise exception 'own_code'; end if;
  select u.created_at into v_born from auth.users u where u.id = p_user;
  if v_born < now() - interval '7 days'
     or v_born <= (select u.created_at from auth.users u where u.id = v_from)
     or exists (select 1 from public.payments y where y.user_id = p_user and y.status in ('paid', 'refunded')) then raise exception 'not_new'; end if;
  insert into public.referrals (user_id, referrer) values (p_user, v_from) on conflict do nothing;
  return found;
end $$;

-- Sign-up with a code (also when the confirmation link is opened on another device).
-- A wrong code never stops the sign-up.
create or replace function public.referral_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'ref', '') <> '' then
    begin perform public.referral_claim(new.id, new.raw_user_meta_data ->> 'ref');
    exception when others then raise warning 'invitation of % not saved: %', new.id, sqlerrm; end;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_referred on auth.users;
create trigger on_auth_user_referred after insert on auth.users for each row execute function public.referral_signup();

-- A payment was paid or refunded. Runs inside that change, so it happens exactly once for every provider.
create or replace function public.referral_payment(y public.payments) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrals%rowtype; e jsonb := coalesce(public.meta_setting('economy'), '{}'::jsonb); v_pct integer; v_cash boolean; v_days integer; v_points integer; v_cents integer; v_bal integer; v_who text := public.meta_name(y.user_id);
begin
  select * into r from public.referrals x where x.user_id = y.user_id for update;
  if not found then return; end if;

  if y.status = 'paid' and r.status = 'joined' then
    v_pct := coalesce((e ->> 'referralPct')::integer, 50);
    v_cash := coalesce((e ->> 'referralCash')::integer, 0) = 1;
    v_days := coalesce((e ->> 'referralHoldDays')::integer, 14);
    if v_pct < 1 then return; end if;
    if exists (select 1 from public.profiles p where p.user_id = r.referrer and p.banned_at is not null) then
      update public.referrals x set status = 'cancelled', payment_id = y.id, bought_at = now(), settled_at = now(), note = 'Account suspended' where x.user_id = r.user_id;
      return;
    end if;
    v_points := case when v_cash then 0 else y.points * v_pct / 100 end;
    v_cents := case when v_cash then y.amount_cents * v_pct / 100 else 0 end;
    update public.referrals x set status = case when v_cash then 'owed' else 'paid' end, payment_id = y.id, percent = v_pct, points = v_points, cents = v_cents, bought_at = now(),
      due_at = case when v_cash then now() + make_interval(days => v_days) end, settled_at = case when v_cash then null else now() end where x.user_id = r.user_id;
    if v_cash then
      perform public.meta_message(r.referrer, 'reward', 'Inkdom', v_who || ' made a first purchase: you get $' || to_char(v_cents / 100.0, 'FM999990.00'), 'We send it to your PayPal account after ' || v_days || ' days. Check that your address is on the page.', 'Invite friends', '/friends');
    else
      perform public.meta_points(r.referrer, v_points, 'reward', 'Invited friend: ' || v_who);
      perform public.meta_message(r.referrer, 'reward', 'Inkdom', v_who || ' made a first purchase: you get ' || v_points || ' points', 'Thank you for inviting friends. The points are in your wallet.', 'Invite friends', '/friends');
    end if;

  elsif y.status = 'refunded' and r.payment_id = y.id and r.status in ('paid', 'owed') then
    if r.status = 'paid' and r.points > 0 then
      -- Like every refund, this may leave a negative balance.
      update public.profiles p set balance = p.balance - r.points, updated_at = now() where p.user_id = r.referrer returning p.balance into v_bal;
      insert into public.point_ledger (user_id, delta, reason, balance_after, note) values (r.referrer, -r.points, 'refund', v_bal, 'Purchase of ' || v_who || ' was refunded');
    end if;
    update public.referrals x set status = 'cancelled', settled_at = now(), note = 'Purchase refunded' where x.user_id = r.user_id;
    perform public.meta_message(r.referrer, 'reward', 'Inkdom', 'Reward taken back: ' || v_who, 'The purchase was refunded, so the reward for it is cancelled.', 'Invite friends', '/friends');
  elsif y.status = 'refunded' and r.payment_id = y.id and r.status = 'sent' then
    update public.referrals x set note = left('REFUNDED AFTER WE PAID. ' || coalesce(x.note, ''), 200) where x.user_id = r.user_id;
  end if;
end $$;

-- A problem with a reward must never cost the buyer their points.
create or replace function public.referral_on_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin perform public.referral_payment(new);
  exception when others then raise warning 'invitation reward for payment % failed: %', new.id, sqlerrm; end;
  return new;
end $$;
drop trigger if exists on_payment_referral on public.payments;
create trigger on_payment_referral after update of status on public.payments for each row when (old.status is distinct from new.status) execute function public.referral_on_payment();

create or replace function public.meta_friends(p_user uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('code', public.referral_code(p_user),
    'payout', (select c.payout from public.referral_codes c where c.user_id = p_user),
    'invited_by', (select public.meta_name(r.referrer) from public.referrals r where r.user_id = p_user),
    'points', (select coalesce(sum(r.points), 0) from public.referrals r where r.referrer = p_user and r.status = 'paid'),
    'cents_sent', (select coalesce(sum(r.cents), 0) from public.referrals r where r.referrer = p_user and r.status = 'sent'),
    'cents_owed', (select coalesce(sum(r.cents), 0) from public.referrals r where r.referrer = p_user and r.status = 'owed'),
    'total', (select count(*) from public.referrals r where r.referrer = p_user),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('name', public.meta_name(x.user_id), 'at', x.created_at, 'status', x.status, 'points', x.points, 'cents', x.cents, 'due_at', x.due_at) order by x.created_at desc)
      from (select * from public.referrals r where r.referrer = p_user order by r.created_at desc limit 100) x), '[]'::jsonb));
$$;

create or replace function public.referral_payout(p_user uuid, p_email text) returns void
language sql security definer set search_path = '' as $$
  select public.referral_code(p_user);
  update public.referral_codes c set payout = nullif(p_email, '') where c.user_id = p_user;
$$;

create or replace function public.admin_referrals(p_status text, p_from integer, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from public.referrals r where p_status is null or r.status = p_status),
    'sums', (select jsonb_build_object('members', count(*), 'buyers', count(*) filter (where bought_at is not null), 'points', coalesce(sum(points) filter (where status = 'paid'), 0),
        'owed', coalesce(sum(cents) filter (where status = 'owed'), 0), 'due', coalesce(sum(cents) filter (where status = 'owed' and due_at <= now()), 0), 'sent', coalesce(sum(cents) filter (where status = 'sent'), 0)) from public.referrals),
    'rows', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('name', public.meta_name(x.user_id), 'referrer_name', public.meta_name(x.referrer), 'payout', (select c.payout from public.referral_codes c where c.user_id = x.referrer),
        'spent', (select y.amount_cents from public.payments y where y.id = x.payment_id)) order by coalesce(x.bought_at, x.created_at) desc)
        from (select * from public.referrals r where p_status is null or r.status = p_status order by coalesce(r.bought_at, r.created_at) desc offset p_from limit p_limit) x), '[]'::jsonb));
$$;

-- The admin has sent the money (action 'sent'), or refuses the reward (action 'cancel').
create or replace function public.admin_referral(p_member uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrals%rowtype;
begin
  select * into r from public.referrals x where x.user_id = p_member for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'owed' then raise exception 'changed'; end if;
  if p_action = 'sent' then
    if r.due_at > now() then raise exception 'too_early'; end if;
    update public.referrals x set status = 'sent', settled_at = now(), note = p_note where x.user_id = p_member;
    perform public.meta_message(r.referrer, 'reward', 'Inkdom', 'We sent you $' || to_char(r.cents / 100.0, 'FM999990.00'), 'It is your reward for inviting ' || public.meta_name(p_member) || '.', 'Invite friends', '/friends');
  elsif p_action = 'cancel' then
    update public.referrals x set status = 'cancelled', settled_at = now(), note = p_note where x.user_id = p_member;
    perform public.meta_message(r.referrer, 'reward', 'Inkdom', 'A reward was cancelled', 'Reason: ' || p_note, 'Invite friends', '/friends');
  else raise exception 'bad_request'; end if;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'referral_code', 'referral_claim', 'referral_signup', 'referral_payment', 'referral_on_payment', 'meta_friends', 'referral_payout', 'admin_referrals', 'admin_referral') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

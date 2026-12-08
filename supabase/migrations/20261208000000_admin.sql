-- Inkdom admin panel (INKDOM_Admin_Plan.md §4). Requires the three earlier migrations.
-- Everything here is server-only: the web app calls it with the service role after checking
-- that the signed-in user is listed in ADMIN_EMAILS. anon/authenticated get no access.

-- ---------------------------------------------------------------- bans + ledger notes
alter table public.profiles add column if not exists banned_at timestamptz;
alter table public.profiles add column if not exists ban_reason text;
alter table public.point_ledger add column if not exists note text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_ban_reason_len') then
    alter table public.profiles
      add constraint profiles_ban_reason_len check (ban_reason is null or char_length(ban_reason) <= 200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'point_ledger_note_len') then
    alter table public.point_ledger
      add constraint point_ledger_note_len check (note is null or char_length(note) <= 200);
  end if;
end $$;

create index if not exists profiles_banned_idx on public.profiles (banned_at) where banned_at is not null;
create index if not exists profiles_created_idx on public.profiles (created_at desc);
create index if not exists payments_status_created_idx on public.payments (status, created_at desc);
create index if not exists online_matches_created_idx on public.online_matches (created_at desc);

-- ---------------------------------------------------------------- audit log (append-only)
create table if not exists public.admin_audit (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  admin_user  uuid references auth.users (id) on delete set null,
  admin_email text check (char_length(admin_email) <= 320),
  action      text not null check (char_length(action) between 1 and 40),
  target_type text not null check (target_type in ('player', 'payment', 'room', 'server')),
  target_id   text check (char_length(target_id) <= 80),
  details     jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8000)
);
create index if not exists admin_audit_created_idx on public.admin_audit (created_at desc);
create index if not exists admin_audit_target_idx on public.admin_audit (target_type, target_id, created_at desc);

alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated;

-- ---------------------------------------------------------------- adjust points (atomic, ledger reason 'adjust')
create or replace function public.admin_adjust_points(p_user_id uuid, p_delta integer, p_note text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bal integer;
begin
  if p_delta = 0 or abs(p_delta) > 1000000 then
    raise exception 'invalid delta %', p_delta;
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user % not found', p_user_id using errcode = 'P0002';
  end if;

  insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;

  update public.profiles
     set balance = profiles.balance + p_delta, updated_at = now()
   where user_id = p_user_id
   returning profiles.balance into v_bal;

  insert into public.point_ledger (user_id, delta, reason, balance_after, note)
  values (p_user_id, p_delta, 'adjust', v_bal, left(p_note, 200));

  return v_bal;
end;
$$;

-- ---------------------------------------------------------------- grant an item for free
create or replace function public.admin_grant_item(p_user_id uuid, p_item_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;
  insert into public.owned_items (user_id, item_id, price_paid)
  values (p_user_id, p_item_id, 0)
  on conflict (user_id, item_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- ---------------------------------------------------------------- revoke an item (optionally refund what was paid)
create or replace function public.admin_revoke_item(p_user_id uuid, p_item_id text, p_refund boolean)
returns table (revoked boolean, refunded integer, balance integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_price integer;
  v_bal integer;
begin
  delete from public.owned_items o
   where o.user_id = p_user_id and o.item_id = p_item_id
  returning o.price_paid into v_price;

  if v_price is null then
    return query select false, 0, (select p.balance from public.profiles p where p.user_id = p_user_id);
    return;
  end if;

  -- Unequip it everywhere in the loadout.
  update public.profiles p
     set loadout = coalesce(
           (select jsonb_object_agg(e.key, e.value) from jsonb_each(p.loadout) e where e.value <> to_jsonb(p_item_id)),
           '{}'::jsonb),
         updated_at = now()
   where p.user_id = p_user_id;

  if p_refund and v_price > 0 then
    update public.profiles
       set balance = profiles.balance + v_price, updated_at = now()
     where user_id = p_user_id
     returning profiles.balance into v_bal;
    insert into public.point_ledger (user_id, delta, reason, item_id, balance_after, note)
    values (p_user_id, v_price, 'refund', p_item_id, v_bal, 'item revoked by admin');
    return query select true, v_price, v_bal;
    return;
  end if;

  return query select true, 0, (select p.balance from public.profiles p where p.user_id = p_user_id);
end;
$$;

-- ---------------------------------------------------------------- user lookup (auth.users is not exposed over the API)
create or replace function public.admin_find_user_by_email(p_email text)
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;

create or replace function public.admin_user_emails(p_ids uuid[])
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz)
language sql
security definer
stable
set search_path = ''
as $$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at
    from auth.users u
   where u.id = any (p_ids);
$$;

-- ---------------------------------------------------------------- dashboard numbers in one call
create or replace function public.admin_overview()
returns jsonb
language sql
security definer
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'players',              (select count(*) from public.profiles),
    'players_7d',           (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'banned',               (select count(*) from public.profiles where banned_at is not null),
    'points_outstanding',   (select coalesce(sum(balance), 0) from public.profiles),
    'payments_paid',        (select count(*) from public.payments where status = 'paid'),
    'revenue_cents',        (select coalesce(sum(amount_cents), 0) from public.payments where status = 'paid'),
    'revenue_cents_30d',    (select coalesce(sum(amount_cents), 0) from public.payments where status = 'paid' and paid_at > now() - interval '30 days'),
    'refunded_cents',       (select coalesce(sum(amount_cents), 0) from public.payments where status = 'refunded'),
    'payments_pending',     (select count(*) from public.payments where status = 'pending'),
    'payments_stale',       (select count(*) from public.payments where status = 'pending' and created_at < now() - interval '1 day'),
    'online_matches',       (select count(*) from public.online_matches),
    'online_matches_24h',   (select count(*) from public.online_matches where created_at > now() - interval '24 hours'),
    'playtest_matches',     (select count(*) from public.match_logs),
    'feedback',             (select count(*) from public.feedback),
    'feedback_7d',          (select count(*) from public.feedback where created_at > now() - interval '7 days'),
    'wallet_inconsistent',  (select count(*) from public.wallet_audit where not consistent)
  );
$$;

revoke all on function public.admin_adjust_points(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.admin_grant_item(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_revoke_item(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_find_user_by_email(text) from public, anon, authenticated;
revoke all on function public.admin_user_emails(uuid[]) from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon, authenticated;
grant execute on function public.admin_adjust_points(uuid, integer, text) to service_role;
grant execute on function public.admin_grant_item(uuid, text) to service_role;
grant execute on function public.admin_revoke_item(uuid, text, boolean) to service_role;
grant execute on function public.admin_find_user_by_email(text) to service_role;
grant execute on function public.admin_user_emails(uuid[]) to service_role;
grant execute on function public.admin_overview() to service_role;

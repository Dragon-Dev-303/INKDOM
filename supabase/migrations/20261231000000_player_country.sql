-- Stikaboom: which country players come from (Admin → Countries). Only the two-letter country is kept, never the IP address.
-- Requires 20261230000000_first_purchase_bonus.sql. Safe to run twice.
alter table public.profiles add column if not exists country text check (country ~ '^[A-Z]{2}$');
alter table public.profiles add column if not exists seen_at timestamptz;
comment on column public.profiles.country is 'Country of the first signed-in visit (two letters). Null = not known yet.';
create index if not exists profiles_country_idx on public.profiles (country, created_at desc);

-- The first known country stays; the last visit moves on.
create or replace function public.note_visit(p_user uuid, p_country text) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set country = coalesce(country, case when p_country ~ '^[A-Z]{2}$' then p_country end), seen_at = now() where user_id = p_user;
$$;

create or replace function public.admin_countries() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.country is null, c.players desc, c.revenue_cents desc, c.country), '[]'::jsonb) from (
    select p.country, count(*) as players,
      count(*) filter (where p.created_at > now() - interval '30 days') as new_30d,
      count(*) filter (where coalesce(p.seen_at, u.last_sign_in_at) > now() - interval '30 days') as active_30d,
      count(*) filter (where y.cents > 0) as buyers,
      coalesce(sum(y.cents), 0) as revenue_cents
    from public.profiles p
    left join auth.users u on u.id = p.user_id
    left join (select user_id, sum(amount_cents) as cents from public.payments where status = 'paid' group by user_id) y on y.user_id = p.user_id
    group by p.country) c;
$$;

revoke all on function public.note_visit(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_countries() from public, anon, authenticated;
grant execute on function public.note_visit(uuid, text) to service_role;
grant execute on function public.admin_countries() to service_role;

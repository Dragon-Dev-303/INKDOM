-- Inkdom: extra points on a player's first purchase (Admin → Economy: firstBuyPct). The checkout writes
-- the promised percentage on the payment; it is paid when the money arrives, once per player.
-- Requires 20261229000000_referrals.sql. Safe to run twice.
alter table public.payments add column if not exists first_bonus_pct integer not null default 0 check (first_bonus_pct between 0 and 200);
alter table public.payments add column if not exists bonus_points integer not null default 0 check (bonus_points >= 0);

create or replace function public.first_purchase(y public.payments) returns void
language plpgsql security definer set search_path = '' as $$
declare v_bonus integer; v_bal integer;
begin
  if y.status = 'paid' and y.first_bonus_pct > 0 then
    v_bonus := y.points * y.first_bonus_pct / 100;
    insert into public.profiles (user_id) values (y.user_id) on conflict (user_id) do nothing;
    -- Two payments arriving together wait for each other here, so only one of them is the first.
    perform 1 from public.profiles p where p.user_id = y.user_id for update;
    if v_bonus < 1 or exists (select 1 from public.payments o where o.user_id = y.user_id and o.id <> y.id and o.status in ('paid', 'refunded')) then return; end if;
    perform public.meta_points(y.user_id, v_bonus, 'reward', 'First purchase bonus');
    update public.payments x set bonus_points = v_bonus where x.id = y.id;
    perform public.meta_message(y.user_id, 'reward', 'Inkdom', 'First purchase: ' || v_bonus || ' extra points', 'Thank you for your first purchase. The extra points are in your wallet.', 'Open the shop', '/shop');
  elsif y.status = 'refunded' and y.bonus_points > 0 then
    -- Like every refund, this may leave a negative balance.
    update public.profiles p set balance = p.balance - y.bonus_points, updated_at = now() where p.user_id = y.user_id returning p.balance into v_bal;
    insert into public.point_ledger (user_id, delta, reason, balance_after, note) values (y.user_id, -y.bonus_points, 'refund', v_bal, 'First purchase bonus taken back');
  end if;
end $$;

-- A problem with the bonus must never cost the buyer the points they paid for.
create or replace function public.first_purchase_on_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin perform public.first_purchase(new);
  exception when others then raise warning 'first purchase bonus for payment % failed: %', new.id, sqlerrm; end;
  return new;
end $$;
-- The name puts it before on_payment_referral, so every payment locks the buyer first, then their friend.
drop trigger if exists on_payment_first on public.payments;
create trigger on_payment_first after update of status on public.payments for each row when (old.status is distinct from new.status) execute function public.first_purchase_on_payment();

revoke all on function public.first_purchase(public.payments) from public, anon, authenticated;
revoke all on function public.first_purchase_on_payment() from public, anon, authenticated;
grant execute on function public.first_purchase(public.payments) to service_role;
grant execute on function public.first_purchase_on_payment() to service_role;

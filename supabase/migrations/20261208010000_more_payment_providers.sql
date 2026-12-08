-- Inkdom: more payment providers (Xsolla gamer payments, PayPal, bank transfer / Wise).
-- Run after 20261124010000_points_payments.sql. Safe to run twice.

alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments
  add constraint payments_provider_check
  check (provider in ('stripe', 'nowpayments', 'xsolla', 'paypal', 'bank'));

-- Bank sync and webhook lookups: open payments per provider, and provider_ref lookups.
create index if not exists payments_provider_status_created_idx on public.payments (provider, status, created_at);

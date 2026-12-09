-- Game modes (INKDOM_Game_Modes_Plan.md M14): online matches can be any online-capable mode.
-- attacker_* / defender_* now mean "first human of the first / second team"; `details` holds
-- every seat (team, name, KOs, damage, XP), the score per team, the objective and the map.

alter table public.online_matches
  add column if not exists mode text not null default 'siege'
    check (mode in ('duel', 'duo', 'tdm', 'ffa', 'siege', 'ctf', 'territory', 'alliance', 'custom')),
  add column if not exists details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8000);

-- Winner: any of the four teams, or null for a draw. Reason: score limits end matches too.
alter table public.online_matches drop constraint if exists online_matches_winner_check;
alter table public.online_matches alter column winner drop not null;
alter table public.online_matches add constraint online_matches_winner_check
  check (winner is null or winner in ('ATTACKER', 'DEFENDER', 'EMERALD', 'AMBER'));

alter table public.online_matches drop constraint if exists online_matches_reason_check;
alter table public.online_matches add constraint online_matches_reason_check
  check (reason in ('CAPTURE', 'TIMEOUT', 'SCORE'));

create index if not exists online_matches_mode_idx on public.online_matches (mode, created_at desc);

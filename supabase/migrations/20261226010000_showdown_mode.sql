-- Showdown (rounds with money and weapons): allow its results in the online match history.
alter table public.online_matches drop constraint if exists online_matches_mode_check;
alter table public.online_matches add constraint online_matches_mode_check
  check (mode in ('duel', 'duo', 'tdm', 'ffa', 'siege', 'ctf', 'flagrun', 'territory', 'alliance', 'custom', 'showdown'));

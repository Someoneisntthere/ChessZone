-- ChessZone permanent match history (run once in Supabase SQL Editor).
-- Dashboard: https://supabase.com/dashboard/project/lltjxmtmnhggbcjgjomt/sql/new
create table if not exists public.cz_game_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  local_game_id text not null,
  username text not null,
  opponent text not null,
  game_kind text not null check (game_kind in ('bot','local','online')),
  result text not null check (result in ('win','loss','draw')),
  you_score text not null default '½',
  opponent_score text not null default '½',
  fen text,
  pgn text,
  white text,
  black text,
  rating_w integer not null default 1200,
  rating_b integer not null default 1200,
  played_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, local_game_id)
);
-- Additive migration for existing installations; preserves existing match history.
alter table public.cz_game_history add column if not exists pgn text;
alter table public.cz_game_history add column if not exists white text;
alter table public.cz_game_history add column if not exists black text;
alter table public.cz_game_history add column if not exists rating_w integer not null default 1200;
alter table public.cz_game_history add column if not exists rating_b integer not null default 1200;

create index if not exists cz_game_history_user_played_idx
  on public.cz_game_history (user_id, played_at desc);
alter table public.cz_game_history enable row level security;
grant select, insert, update on public.cz_game_history to authenticated;
drop policy if exists "Players read own match history" on public.cz_game_history;
create policy "Players read own match history"
  on public.cz_game_history for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Players add own match history" on public.cz_game_history;
create policy "Players add own match history"
  on public.cz_game_history for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "Players update own match history" on public.cz_game_history;
create policy "Players update own match history"
  on public.cz_game_history for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

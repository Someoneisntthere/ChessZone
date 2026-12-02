-- ChessZone shared Elo ratings
-- Run this once in Supabase SQL Editor.
alter table public.cz_profiles
  add column if not exists elo integer not null default 500;

alter table public.cz_profiles
  add constraint cz_profiles_elo_range
  check (elo between 100 and 4000);

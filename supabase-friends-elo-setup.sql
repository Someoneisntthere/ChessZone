-- ChessZone shared Elo ratings
-- Run this once in Supabase SQL Editor. Safe to run again.
alter table public.cz_profiles
  add column if not exists elo integer not null default 500;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cz_profiles_elo_range'
      and conrelid = 'public.cz_profiles'::regclass
  ) then
    alter table public.cz_profiles
      add constraint cz_profiles_elo_range check (elo between 100 and 4000);
  end if;
end $$;

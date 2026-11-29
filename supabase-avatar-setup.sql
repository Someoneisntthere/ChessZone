-- Run once in Supabase SQL Editor to enable profile pictures in online matches.
alter table public.cz_profiles
  add column if not exists avatar_data text;

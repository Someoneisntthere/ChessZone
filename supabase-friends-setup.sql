-- ChessZone friends table
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
create table if not exists public.cz_friends (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint cz_friends_distinct_users check (user_low < user_high)
);

alter table public.cz_friends enable row level security;

drop policy if exists "Friends can view their own links" on public.cz_friends;
create policy "Friends can view their own links"
on public.cz_friends for select to authenticated
using (auth.uid() = user_low or auth.uid() = user_high);

drop policy if exists "Users can add friend links" on public.cz_friends;
create policy "Users can add friend links"
on public.cz_friends for insert to authenticated
with check (auth.uid() = user_low or auth.uid() = user_high);

drop policy if exists "Friends can remove their own links" on public.cz_friends;
create policy "Friends can remove their own links"
on public.cz_friends for delete to authenticated
using (auth.uid() = user_low or auth.uid() = user_high);

grant select, insert, delete on public.cz_friends to authenticated;

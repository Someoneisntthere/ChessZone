-- Persist gameplay and privacy preferences; enforce privacy choices in database policies.
alter table public.cz_profiles
  add column if not exists profile_public boolean not null default true,
  add column if not exists allow_friend_requests boolean not null default true,
  add column if not exists allow_game_invites boolean not null default true,
  add column if not exists show_online_status boolean not null default true,
  add column if not exists save_games boolean not null default true;

drop policy if exists "profiles readable by signed in players" on public.cz_profiles;
create policy "profiles visible to owner friends or public" on public.cz_profiles
for select to authenticated
using (
  id = (select auth.uid())
  or profile_public = true
  or exists (
    select 1 from public.cz_friends f
    where (f.user_low = (select auth.uid()) and f.user_high = cz_profiles.id)
       or (f.user_high = (select auth.uid()) and f.user_low = cz_profiles.id)
  )
);

drop policy if exists "Users can add friend links" on public.cz_friends;
create policy "Users can add friend links when allowed" on public.cz_friends
for insert to authenticated
with check (
  (auth.uid() = user_low or auth.uid() = user_high)
  and exists (
    select 1 from public.cz_profiles p
    where p.id = case when auth.uid() = user_low then user_high else user_low end
      and p.allow_friend_requests = true
  )
);

drop policy if exists "players can send invites" on public.cz_invites;
create policy "players can send invites when allowed" on public.cz_invites
for insert to authenticated
with check (
  from_id = (select auth.uid())
  and from_id <> to_id
  and exists (
    select 1 from public.cz_profiles p
    where p.id = to_id and p.allow_game_invites = true
  )
);

drop policy if exists "Players add own match history" on public.cz_game_history;
create policy "Players add own match history when enabled" on public.cz_game_history
for insert to authenticated
with check (
  auth.uid() = user_id
  and exists (select 1 from public.cz_profiles p where p.id = auth.uid() and p.save_games = true)
);

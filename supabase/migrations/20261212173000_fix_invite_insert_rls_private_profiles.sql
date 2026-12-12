-- Fix invite INSERT checks when the recipient has a private profile.
-- The policy must read only allow_game_invites without exposing private profile rows.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.can_receive_game_invite(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and target_user_id is not null
     and target_user_id <> (select auth.uid())
     and exists (
       select 1
       from public.cz_profiles p
       where p.id = target_user_id
         and p.allow_game_invites is true
     );
$$;

revoke all on function private.can_receive_game_invite(uuid) from public, anon;
grant execute on function private.can_receive_game_invite(uuid) to authenticated;

drop policy if exists "players can send invites when allowed" on public.cz_invites;
create policy "players can send invites when allowed" on public.cz_invites
for insert to authenticated
with check (
  from_id = (select auth.uid())
  and from_id <> to_id
  and private.can_receive_game_invite(to_id)
);

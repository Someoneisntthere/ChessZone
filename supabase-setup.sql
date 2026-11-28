-- ChessZone fresh multiplayer setup
-- Run this whole file in Supabase Dashboard > SQL Editor > New query.
-- Uses Supabase anonymous authentication. Enable it at Authentication > Providers > Anonymous.

create extension if not exists pgcrypto;

create table if not exists public.cz_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  username_lower text not null unique,
  updated_at timestamptz not null default now()
);

create table if not exists public.cz_games (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  white_id uuid not null references auth.users(id),
  black_id uuid not null references auth.users(id),
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn text not null default '',
  current_turn text not null default 'w' check (current_turn in ('w','b')),
  status text not null default 'playing' check (status in ('playing','finished')),
  updated_at timestamptz not null default now()
);

create table if not exists public.cz_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references auth.users(id) on delete cascade,
  to_id uuid not null references auth.users(id) on delete cascade,
  from_color text not null check (from_color in ('w','b')),
  to_color text not null check (to_color in ('w','b')),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  game_id uuid references public.cz_games(id),
  created_at timestamptz not null default now()
);

alter table public.cz_profiles enable row level security;
alter table public.cz_games enable row level security;
alter table public.cz_invites enable row level security;

drop policy if exists "profiles readable by signed in players" on public.cz_profiles;
create policy "profiles readable by signed in players" on public.cz_profiles for select to authenticated using (true);
drop policy if exists "players can insert own profile" on public.cz_profiles;
create policy "players can insert own profile" on public.cz_profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "players can update own profile" on public.cz_profiles;
create policy "players can update own profile" on public.cz_profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "players can read their invites" on public.cz_invites;
create policy "players can read their invites" on public.cz_invites for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
drop policy if exists "players can send invites" on public.cz_invites;
create policy "players can send invites" on public.cz_invites for insert to authenticated with check (from_id = auth.uid() and from_id <> to_id);
drop policy if exists "recipients can update invites" on public.cz_invites;
create policy "recipients can update invites" on public.cz_invites for update to authenticated using (to_id = auth.uid()) with check (to_id = auth.uid());

drop policy if exists "game players can read games" on public.cz_games;
create policy "game players can read games" on public.cz_games for select to authenticated using (white_id = auth.uid() or black_id = auth.uid());

create or replace function public.cz_accept_invite(invite_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare inv public.cz_invites%rowtype; g public.cz_games%rowtype; code text;
begin
  select * into inv from public.cz_invites where id = invite_id for update;
  if not found or inv.to_id <> auth.uid() then raise exception 'Invitation not found.'; end if;
  if inv.status <> 'pending' then raise exception 'This invitation is no longer pending.'; end if;
  code := upper(substr(encode(gen_random_bytes(5),'hex'),1,6));
  insert into public.cz_games(room_code,white_id,black_id)
  values(code, case when inv.from_color='w' then inv.from_id else inv.to_id end,
              case when inv.from_color='b' then inv.from_id else inv.to_id end)
  returning * into g;
  update public.cz_invites set status='accepted',game_id=g.id where id=inv.id;
  return jsonb_build_object('game_id',g.id,'room_code',g.room_code,'player_color',inv.to_color);
end $$;

create or replace function public.cz_join_room(room_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.cz_games%rowtype; c text;
begin
  select * into g from public.cz_games where cz_games.room_code=upper(trim(cz_join_room.room_code)) for update;
  if not found then raise exception 'Room code not found.'; end if;
  if g.white_id=auth.uid() then c:='w'; elsif g.black_id=auth.uid() then c:='b'; else raise exception 'This room belongs to another pair of players. Join through an invitation.'; end if;
  return jsonb_build_object('game_id',g.id,'room_code',g.room_code,'player_color',c);
end $$;

create or replace function public.cz_save_move(game_id uuid,new_fen text,new_pgn text,next_turn text)
returns void language plpgsql security definer set search_path = public as $$
declare g public.cz_games%rowtype;
begin
  if next_turn not in ('w','b') then raise exception 'Invalid turn.'; end if;
  select * into g from public.cz_games where id=game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if g.status <> 'playing' then raise exception 'Game is finished.'; end if;
  if g.current_turn='w' and g.white_id<>auth.uid() then raise exception 'It is White''s turn.'; end if;
  if g.current_turn='b' and g.black_id<>auth.uid() then raise exception 'It is Black''s turn.'; end if;
  update public.cz_games set fen=new_fen,pgn=new_pgn,current_turn=next_turn,updated_at=now() where id=game_id;
end $$;

grant select,insert,update on public.cz_profiles to authenticated;
grant select,insert,update on public.cz_invites to authenticated;
grant select on public.cz_games to authenticated;
grant execute on function public.cz_accept_invite(uuid) to authenticated;
grant execute on function public.cz_join_room(text) to authenticated;
grant execute on function public.cz_save_move(uuid,text,text,text) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.cz_invites;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.cz_games;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

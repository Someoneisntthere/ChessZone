-- ChessZone mutual draw offers and fair online Elo rating.
alter table public.cz_profiles add column if not exists elo integer not null default 500;
-- Run in Supabase SQL Editor after online relay/resignation setup.

create table if not exists public.cz_draw_offers (
 game_id uuid primary key references public.cz_games(id) on delete cascade,
 offered_by uuid not null references auth.users(id),
 white_accepted boolean not null default false,
 black_accepted boolean not null default false,
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 updated_at timestamptz not null default now()
);
alter table public.cz_draw_offers enable row level security;
drop policy if exists "Players read draw offers" on public.cz_draw_offers;
create policy "Players read draw offers" on public.cz_draw_offers for select to authenticated
using (exists(select 1 from public.cz_games g where g.id=game_id and (g.white_id=auth.uid() or g.black_id=auth.uid())));
grant select on public.cz_draw_offers to authenticated;

create table if not exists public.cz_game_results (
 game_id uuid primary key references public.cz_games(id) on delete cascade,
 white_score numeric not null check(white_score between 0 and 1),
 white_change integer not null, black_change integer not null,
 recorded_at timestamptz not null default now()
);
alter table public.cz_game_results enable row level security;
drop policy if exists "Players read online ratings result" on public.cz_game_results;
create policy "Players read online ratings result" on public.cz_game_results for select to authenticated
using (exists(select 1 from public.cz_games g where g.id=game_id and (g.white_id=auth.uid() or g.black_id=auth.uid())));
grant select on public.cz_game_results to authenticated;

create or replace function public.cz_finish_online_game(game_id uuid, white_score numeric)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare g public.cz_games%rowtype; wr integer; br integer; we numeric;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if white_score not in (0,0.5,1) then raise exception 'Invalid score'; end if;
 select * into g from public.cz_games where id=game_id for update;
 if not found or (auth.uid()<>g.white_id and auth.uid()<>g.black_id) then raise exception 'Game/player not found'; end if;
 if exists(select 1 from public.cz_game_results r where r.game_id=cz_finish_online_game.game_id) then return jsonb_build_object('already_recorded',true); end if;
 select coalesce(elo,500) into wr from public.cz_profiles where id=g.white_id;
 select coalesce(elo,500) into br from public.cz_profiles where id=g.black_id;
 we:=1/(1+power(10::numeric,(br-wr)/400.0));
 wr:=round(32*(white_score-we)); br:=round(32*((1-white_score)-(1-we)));
 insert into public.cz_game_results(game_id,white_score,white_change,black_change) values(game_id,white_score,wr,br);
 update public.cz_profiles set elo=greatest(100,coalesce(elo,500)+wr),updated_at=now() where id=g.white_id;
 update public.cz_profiles set elo=greatest(100,coalesce(elo,500)+br),updated_at=now() where id=g.black_id;
 return jsonb_build_object('white_change',wr,'black_change',br,'white_score',white_score);
end $$;
grant execute on function public.cz_finish_online_game(uuid,numeric) to authenticated;

create or replace function public.cz_draw_action(game_id uuid, action text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare g public.cz_games%rowtype; d public.cz_draw_offers%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if action not in ('accept','decline') then raise exception 'Invalid action'; end if;
 select * into g from public.cz_games where id=game_id for update;
 if not found or (auth.uid()<>g.white_id and auth.uid()<>g.black_id) then raise exception 'Game/player not found'; end if;
 if g.status<>'playing' then raise exception 'Game is not active'; end if;
 select * into d from public.cz_draw_offers where cz_draw_offers.game_id=cz_draw_action.game_id for update;
 if not found then
  insert into public.cz_draw_offers(game_id,offered_by,white_accepted,black_accepted)
  values(game_id,auth.uid(),auth.uid()=g.white_id,auth.uid()=g.black_id) returning * into d;
 else
  if d.status<>'pending' then return jsonb_build_object('status',d.status); end if;
  if action='decline' then
   update public.cz_draw_offers set status='declined',updated_at=now() where cz_draw_offers.game_id=cz_draw_action.game_id;
   return jsonb_build_object('status','declined');
  end if;
  update public.cz_draw_offers set white_accepted=white_accepted or auth.uid()=g.white_id,
   black_accepted=black_accepted or auth.uid()=g.black_id,updated_at=now()
  where cz_draw_offers.game_id=cz_draw_action.game_id returning * into d;
 end if;
 if d.white_accepted and d.black_accepted then
  update public.cz_draw_offers set status='accepted',updated_at=now() where cz_draw_offers.game_id=cz_draw_action.game_id;
  perform public.cz_finish_online_game(game_id,0.5);
  return jsonb_build_object('status','accepted');
 end if;
 return jsonb_build_object('status','pending');
end $$;
grant execute on function public.cz_draw_action(uuid,text) to authenticated;

-- Elo ratings are calculated by the database: expected-score formula, K=32.
-- Rating changes are equal-and-opposite (zero-sum), and a result can only be recorded once.

-- Apply online Elo for resignation and the Leave Online Game action too.
create or replace function public.cz_resign_game(game_id uuid)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare g public.cz_games%rowtype; resigned_status text; white_score numeric;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into g from public.cz_games where id=game_id for update;
 if not found then raise exception 'Game not found'; end if;
 if auth.uid()=g.white_id then resigned_status:='resigned_white';white_score:=0;
 elsif auth.uid()=g.black_id then resigned_status:='resigned_black';white_score:=1;
 else raise exception 'You are not a player in this game'; end if;
 if g.status<>'playing' then raise exception 'Game is already over'; end if;
 update public.cz_games set status=resigned_status,updated_at=now() where id=game_id;
 perform public.cz_finish_online_game(game_id,white_score);
 return jsonb_build_object('status',resigned_status);
end $$;
grant execute on function public.cz_resign_game(uuid) to authenticated;

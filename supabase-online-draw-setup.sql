-- ChessZone mutual online draw offers. Run the FULL file in Supabase SQL Editor.
-- Drop the previous function so PostgreSQL cannot retain its old parameter definition.
drop function if exists public.cz_offer_draw(uuid);

alter table public.cz_games drop constraint if exists cz_games_status_check;

create table if not exists public.cz_game_draw_offers (
  game_id uuid primary key references public.cz_games(id) on delete cascade,
  offered_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cz_game_draw_offers enable row level security;
drop policy if exists "Players can read draw offers" on public.cz_game_draw_offers;
create policy "Players can read draw offers"
on public.cz_game_draw_offers for select to authenticated
using (exists (
  select 1 from public.cz_games g
  where g.id = cz_game_draw_offers.game_id
    and (g.white_id = auth.uid() or g.black_id = auth.uid())
));
grant select on public.cz_game_draw_offers to authenticated;

create function public.cz_offer_draw(game_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  g public.cz_games%rowtype;
  existing_offer public.cz_game_draw_offers%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;

  select * into g
  from public.cz_games as games
  where games.id = cz_offer_draw.game_id
  for update;

  if not found then raise exception 'Game not found'; end if;
  if auth.uid() <> g.white_id and auth.uid() <> g.black_id then
    raise exception 'You are not a player in this game';
  end if;
  if g.status <> 'playing' then raise exception 'Game is already over'; end if;

  select offers.* into existing_offer
  from public.cz_game_draw_offers as offers
  where offers.game_id = cz_offer_draw.game_id;

  if not found then
    insert into public.cz_game_draw_offers(game_id, offered_by)
    values (cz_offer_draw.game_id, auth.uid());
    return jsonb_build_object('status','offered');
  end if;

  if existing_offer.offered_by = auth.uid() then
    return jsonb_build_object('status','offered');
  end if;

  update public.cz_games as games
  set status = 'draw', updated_at = now()
  where games.id = cz_offer_draw.game_id;

  delete from public.cz_game_draw_offers as offers
  where offers.game_id = cz_offer_draw.game_id;

  return jsonb_build_object('status','draw');
end;
$$;
grant execute on function public.cz_offer_draw(uuid) to authenticated;

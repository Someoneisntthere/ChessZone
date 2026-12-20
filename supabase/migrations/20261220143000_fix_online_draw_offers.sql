create or replace function public.cz_offer_draw(game_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $function$
declare g public.cz_games%rowtype; existing_offer public.cz_game_draw_offers%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into g from public.cz_games games where games.id = cz_offer_draw.game_id for update;
 if not found then raise exception 'Game not found'; end if;
 if auth.uid() <> g.white_id and auth.uid() <> g.black_id then raise exception 'You are not a player in this game'; end if;
 if g.status <> 'playing' then raise exception 'Game is already over'; end if;
 select offers.* into existing_offer from public.cz_game_draw_offers offers where offers.game_id = cz_offer_draw.game_id for update;
 if not found then
  insert into public.cz_game_draw_offers(game_id,offered_by) values(cz_offer_draw.game_id,auth.uid());
  return jsonb_build_object('status','offered');
 end if;
 if existing_offer.offered_by = auth.uid() then return jsonb_build_object('status','offered'); end if;
 update public.cz_games set status='draw',updated_at=now() where id=cz_offer_draw.game_id;
 perform public.cz_finish_online_game(cz_offer_draw.game_id,0.5);
 delete from public.cz_game_draw_offers where cz_game_draw_offers.game_id=cz_offer_draw.game_id;
 return jsonb_build_object('status','draw');
end; $function$;

create or replace function public.cz_decline_draw(game_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $function$
declare g public.cz_games%rowtype; d public.cz_game_draw_offers%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into g from public.cz_games games where games.id=cz_decline_draw.game_id for update;
 if not found or (auth.uid()<>g.white_id and auth.uid()<>g.black_id) then raise exception 'Game/player not found'; end if;
 if g.status<>'playing' then raise exception 'Game is already over'; end if;
 select * into d from public.cz_game_draw_offers offers where offers.game_id=cz_decline_draw.game_id for update;
 if not found then return jsonb_build_object('status','none'); end if;
 if d.offered_by=auth.uid() then raise exception 'You cannot decline your own draw offer'; end if;
 delete from public.cz_game_draw_offers where cz_game_draw_offers.game_id=cz_decline_draw.game_id;
 return jsonb_build_object('status','declined');
end; $function$;

revoke all on function public.cz_offer_draw(uuid) from public;
grant execute on function public.cz_offer_draw(uuid) to authenticated;
revoke all on function public.cz_decline_draw(uuid) from public;
grant execute on function public.cz_decline_draw(uuid) to authenticated;

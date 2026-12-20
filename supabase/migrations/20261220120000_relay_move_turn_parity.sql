create or replace function public.cz_relay_move(
  game_id uuid, expected_fen text, move_uci text, move_san text,
  new_fen text, new_pgn text, next_turn text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  g public.cz_games%rowtype;
  logged_ply integer;
  fen_ply integer;
  next_ply integer;
  expected_mover text;
begin
  if auth.uid() is null then raise exception 'Sign in required.'; end if;
  if next_turn not in ('w','b') then raise exception 'Invalid next turn.'; end if;
  if move_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'Invalid move notation.'; end if;

  select * into g from public.cz_games
  where id = cz_relay_move.game_id for update;

  if not found then raise exception 'Game not found.'; end if;
  if g.status <> 'playing' then raise exception 'Game is finished.'; end if;
  if g.fen <> expected_fen then raise exception 'Position changed. Sync the board and retry.'; end if;

  select coalesce(max(ply), 0) into logged_ply
  from public.cz_game_moves
  where cz_game_moves.game_id = cz_relay_move.game_id;

  -- FEN provides a safe fallback for games created before the move relay log.
  fen_ply := case
    when split_part(g.fen, ' ', 2) = 'b'
      then 2 * (split_part(g.fen, ' ', 6)::integer - 1) + 1
    else 2 * (split_part(g.fen, ' ', 6)::integer - 1)
  end;
  next_ply := greatest(logged_ply, fen_ply) + 1;

  -- White owns odd-numbered plies; Black owns even-numbered plies.
  expected_mover := case when mod(next_ply, 2) = 1 then 'w' else 'b' end;

  if split_part(g.fen, ' ', 2) <> expected_mover then
    raise exception 'Move sequence does not match the saved board position. Re-sync this game.';
  end if;
  if expected_mover = 'w' and g.white_id <> auth.uid() then
    raise exception 'It is White''s move (move %).', next_ply;
  end if;
  if expected_mover = 'b' and g.black_id <> auth.uid() then
    raise exception 'It is Black''s move (move %).', next_ply;
  end if;
  if next_turn <> (case when expected_mover = 'w' then 'b' else 'w' end) then
    raise exception 'The next turn must alternate after move %.', next_ply;
  end if;
  if split_part(new_fen, ' ', 2) <> next_turn then
    raise exception 'The submitted board position has the wrong next turn.';
  end if;

  insert into public.cz_game_moves(game_id, ply, player_id, uci, san, fen, pgn)
  values(cz_relay_move.game_id, next_ply, auth.uid(), move_uci, move_san, new_fen, new_pgn);

  update public.cz_games
  set fen = new_fen, pgn = new_pgn, current_turn = next_turn, updated_at = now()
  where id = cz_relay_move.game_id;

  return jsonb_build_object('ply', next_ply, 'fen', new_fen, 'next_turn', next_turn, 'mover', expected_mover);
end;
$function$;

revoke all on function public.cz_relay_move(uuid, text, text, text, text, text, text) from public;
grant execute on function public.cz_relay_move(uuid, text, text, text, text, text, text) to authenticated;

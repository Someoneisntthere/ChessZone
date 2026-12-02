-- ChessZone online move relay rebuild
-- Run once in Supabase SQL Editor. Safe to run again.
-- Online games now use an ordered move log and database polling; game-board
-- synchronization no longer depends on a Realtime channel being subscribed.

create table if not exists public.cz_game_moves (
  game_id uuid not null references public.cz_games(id) on delete cascade,
  ply integer not null check (ply > 0),
  player_id uuid not null references auth.users(id) on delete cascade,
  uci text not null check (uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  san text not null,
  fen text not null,
  pgn text not null default '',
  created_at timestamptz not null default now(),
  primary key (game_id, ply)
);

alter table public.cz_game_moves enable row level security;

drop policy if exists "Players can read game move relay" on public.cz_game_moves;
create policy "Players can read game move relay"
on public.cz_game_moves for select to authenticated
using (
  exists (
    select 1 from public.cz_games g
    where g.id = cz_game_moves.game_id
      and (g.white_id = auth.uid() or g.black_id = auth.uid())
  )
);

grant select on public.cz_game_moves to authenticated;

create or replace function public.cz_relay_move(
  game_id uuid,
  expected_fen text,
  move_uci text,
  move_san text,
  new_fen text,
  new_pgn text,
  next_turn text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.cz_games%rowtype;
  next_ply integer;
begin
  if auth.uid() is null then raise exception 'Sign in required.'; end if;
  if next_turn not in ('w','b') then raise exception 'Invalid next turn.'; end if;
  if move_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'Invalid move notation.'; end if;

  select * into g
  from public.cz_games
  where id = cz_relay_move.game_id
  for update;

  if not found then raise exception 'Game not found.'; end if;
  if g.status <> 'playing' then raise exception 'Game is finished.'; end if;
  if g.fen <> expected_fen then raise exception 'Position changed. Sync the board and retry.'; end if;

  if g.current_turn = 'w' and g.white_id <> auth.uid() then raise exception 'It is White''s turn.'; end if;
  if g.current_turn = 'b' and g.black_id <> auth.uid() then raise exception 'It is Black''s turn.'; end if;
  if next_turn = g.current_turn then raise exception 'Turn must alternate.'; end if;

  select coalesce(max(ply), 0) + 1 into next_ply
  from public.cz_game_moves
  where cz_game_moves.game_id = cz_relay_move.game_id;

  insert into public.cz_game_moves(game_id, ply, player_id, uci, san, fen, pgn)
  values(cz_relay_move.game_id, next_ply, auth.uid(), move_uci, move_san, new_fen, new_pgn);

  update public.cz_games
  set fen = new_fen,
      pgn = new_pgn,
      current_turn = next_turn,
      updated_at = now()
  where id = cz_relay_move.game_id;

  return jsonb_build_object('ply', next_ply, 'fen', new_fen, 'next_turn', next_turn);
end;
$$;

grant execute on function public.cz_relay_move(uuid,text,text,text,text,text,text) to authenticated;

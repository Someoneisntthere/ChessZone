-- ChessZone online resignation. Run once in Supabase SQL Editor.
create or replace function public.cz_resign_game(game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  g public.cz_games%rowtype;
  resigned_status text;
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;

  select * into g
  from public.cz_games
  where id = game_id
  for update;

  if not found then
    raise exception 'Game not found';
  end if;

  if auth.uid() = g.white_id then
    resigned_status := 'resigned_white';
  elsif auth.uid() = g.black_id then
    resigned_status := 'resigned_black';
  else
    raise exception 'You are not a player in this game';
  end if;

  if g.status <> 'playing' then
    raise exception 'Game is already over';
  end if;

  update public.cz_games
  set status = resigned_status, updated_at = now()
  where id = game_id;

  return jsonb_build_object('status', resigned_status);
end;
$$;

grant execute on function public.cz_resign_game(uuid) to authenticated;

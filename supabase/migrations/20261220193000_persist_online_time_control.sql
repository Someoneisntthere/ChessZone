-- Persist the selected online clock duration from invitation through the game.
alter table public.cz_invites
  add column if not exists time_control_seconds integer not null default 60;
alter table public.cz_invites
  drop constraint if exists cz_invites_time_control_seconds_check;
alter table public.cz_invites
  add constraint cz_invites_time_control_seconds_check
  check (time_control_seconds between 0 and 7200);

alter table public.cz_games
  add column if not exists time_control_seconds integer not null default 600;
alter table public.cz_games
  drop constraint if exists cz_games_time_control_seconds_check;
alter table public.cz_games
  add constraint cz_games_time_control_seconds_check
  check (time_control_seconds between 0 and 7200);

create or replace function public.cz_accept_invite(invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  inv public.cz_invites%rowtype;
  g public.cz_games%rowtype;
  code text;
  initial_fen text;
begin
  select * into inv
  from public.cz_invites
  where id = invite_id
  for update;

  if not found or inv.to_id <> auth.uid() then
    raise exception 'Invitation not found.';
  end if;
  if inv.status <> 'pending' then
    raise exception 'This invitation is no longer pending.';
  end if;

  initial_fen := coalesce(
    nullif(trim(inv.custom_fen), ''),
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );

  code := upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 6));

  insert into public.cz_games(room_code, white_id, black_id, fen, time_control_seconds)
  values (
    code,
    case when inv.from_color = 'w' then inv.from_id else inv.to_id end,
    case when inv.from_color = 'b' then inv.from_id else inv.to_id end,
    initial_fen,
    inv.time_control_seconds
  )
  returning * into g;

  update public.cz_invites
  set status = 'accepted', game_id = g.id
  where id = inv.id;

  return jsonb_build_object(
    'game_id', g.id,
    'room_code', g.room_code,
    'player_color', inv.to_color,
    'time_control_seconds', g.time_control_seconds
  );
end
$function$;

revoke all on function public.cz_accept_invite(uuid) from public;
grant execute on function public.cz_accept_invite(uuid) to authenticated;

create or replace function public.cz_player_badges(target_user_id uuid)
returns table (
  badge_code text,
  badge_name text,
  badge_description text,
  badge_tier text,
  earned boolean,
  progress integer,
  goal integer,
  staff_role text
)
language sql
stable
security definer
set search_path = ''
as $$
with target as (
  select p.id
  from public.cz_profiles p
  where p.id = target_user_id
    and (p.id = (select auth.uid()) or p.profile_public is distinct from false)
),
history as (
  select h.id, h.result, h.game_kind, h.pgn, h.played_at
  from public.cz_game_history h
  join target t on t.id = h.user_id
),
numbered as (
  select h.*,
         sum(case when h.result = 'win' then 0 else 1 end)
           over (order by h.played_at, h.id) as streak_group
  from history h
),
streaks as (
  select max(win_count)::integer as best_streak
  from (
    select count(*) filter (where result = 'win')::integer as win_count
    from numbered
    group by streak_group
  ) grouped
),
metrics as (
  select
    count(*)::integer as games,
    count(*) filter (where result = 'win')::integer as wins,
    count(*) filter (where result = 'draw')::integer as draws,
    count(*) filter (where game_kind = 'online')::integer as online_games,
    count(*) filter (where result = 'win' and coalesce(pgn, '') like '%#%')::integer as checkmate_wins
  from history
),
staff as (
  select coalesce((
    select r.role
    from public.cz_staff_roles r
    join target t on t.id = r.user_id
    limit 1
  ), 'player') as role
)
select b.code, b.name, b.description, b.tier,
       b.current_progress >= b.goal,
       least(b.current_progress, b.goal)::integer,
       b.goal,
       staff.role
from metrics m
cross join streaks s
cross join staff
cross join lateral (
  values
    ('first_victory','First Victory','Win your first saved game.','bronze',m.wins,1),
    ('wins_10','10 Wins','Win 10 games.','bronze',m.wins,10),
    ('wins_50','50 Wins','Win 50 games.','silver',m.wins,50),
    ('wins_100','100 Wins','Win 100 games.','gold',m.wins,100),
    ('winning_streak_5','Winning Streak','Win 5 games in a row.','silver',coalesce(s.best_streak,0),5),
    ('unstoppable_10','Unstoppable','Win 10 games in a row.','gold',coalesce(s.best_streak,0),10),
    ('draw_master_10','Draw Master','Finish 10 games in a draw.','bronze',m.draws,10),
    ('online_player','Online Player','Complete your first online game.','bronze',m.online_games,1),
    ('veteran_100','Veteran','Play 100 saved games.','gold',m.games,100),
    ('checkmate_artist_25','Checkmate Artist','Win 25 games recorded with checkmate notation.','platinum',m.checkmate_wins,25)
) as b(code,name,description,tier,current_progress,goal)
where exists (select 1 from target)
order by case b.tier when 'bronze' then 1 when 'silver' then 2 when 'gold' then 3 else 4 end, b.goal;
$$;

revoke all on function public.cz_player_badges(uuid) from public, anon;
grant execute on function public.cz_player_badges(uuid) to authenticated;

-- ChessZone achievement system
-- The RPC derives progress from cz_game_history; no new table is required.
-- It returns 28 achievements and preserves the existing RPC return contract.
-- Public profiles can be viewed; private profiles remain owner-only.
-- Execution remains authenticated-only (anon is explicitly denied).

CREATE OR REPLACE FUNCTION public.cz_player_badges(target_user_id uuid)
 RETURNS TABLE(badge_code text, badge_name text, badge_description text, badge_tier text, earned boolean, progress integer, goal integer, staff_role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH target AS (
  SELECT p.id
  FROM public.cz_profiles p
  WHERE p.id = target_user_id
    AND (p.id = (SELECT auth.uid()) OR p.profile_public IS DISTINCT FROM false)
),
history AS (
  SELECT h.id, h.result, h.game_kind, h.pgn, h.played_at
  FROM public.cz_game_history h
  JOIN target t ON t.id = h.user_id
),
numbered AS (
  SELECT h.*,
         SUM(CASE WHEN h.result = 'win' THEN 0 ELSE 1 END)
           OVER (ORDER BY h.played_at, h.id ROWS UNBOUNDED PRECEDING) AS streak_group
  FROM history h
),
streaks AS (
  SELECT COALESCE(MAX(win_count), 0)::integer AS best_streak
  FROM (
    SELECT COUNT(*) FILTER (WHERE result = 'win')::integer AS win_count
    FROM numbered
    GROUP BY streak_group
  ) grouped
),
metrics AS (
  SELECT
    COUNT(*)::integer AS games,
    COUNT(*) FILTER (WHERE result = 'win')::integer AS wins,
    COUNT(*) FILTER (WHERE result = 'draw')::integer AS draws,
    COUNT(*) FILTER (WHERE game_kind = 'online')::integer AS online_games,
    COUNT(*) FILTER (WHERE game_kind = 'bot' AND result = 'win')::integer AS bot_wins,
    COUNT(*) FILTER (WHERE result = 'win' AND COALESCE(pgn, '') LIKE '%#%')::integer AS checkmate_wins,
    COUNT(*) FILTER (
      WHERE COALESCE(pgn, '') ~ '(^|[[:space:]])O-O(-O)?([+#?![:space:]]|$)'
    )::integer AS castling_games,
    COUNT(*) FILTER (WHERE COALESCE(pgn, '') ~ '=[QRBN]')::integer AS promotion_games,
    COUNT(DISTINCT ((regexp_match(
      COALESCE(pgn, ''),
      '^[[:space:]]*[0-9]+[.][[:space:]]*([A-Za-z0-9+#=/-]+)'
    ))[1]))::integer AS unique_openings
  FROM history
),
staff AS (
  SELECT COALESCE((
    SELECT r.role
    FROM public.cz_staff_roles r
    JOIN target t ON t.id = r.user_id
    LIMIT 1
  ), 'player') AS role
)
SELECT
  b.code,
  b.name,
  b.description,
  b.tier,
  b.current_progress >= b.goal,
  LEAST(b.current_progress, b.goal)::integer,
  b.goal,
  staff.role
FROM metrics m
CROSS JOIN streaks s
CROSS JOIN staff
CROSS JOIN LATERAL (
  VALUES
    ('first_victory', 'First Victory', 'Win your first saved game.', 'bronze', m.wins, 1),
    ('wins_10', '10 Wins', 'Win 10 games.', 'bronze', m.wins, 10),
    ('wins_25', '25 Wins', 'Win 25 games.', 'silver', m.wins, 25),
    ('wins_50', '50 Wins', 'Win 50 games.', 'silver', m.wins, 50),
    ('wins_100', '100 Wins', 'Win 100 games.', 'gold', m.wins, 100),
    ('winning_streak_3', 'Three in a Row', 'Win 3 games in a row.', 'bronze', COALESCE(s.best_streak, 0), 3),
    ('winning_streak_5', 'Winning Streak', 'Win 5 games in a row.', 'silver', COALESCE(s.best_streak, 0), 5),
    ('unstoppable_10', 'Unstoppable', 'Win 10 games in a row.', 'gold', COALESCE(s.best_streak, 0), 10),
    ('draw_master_10', 'Draw Master', 'Finish 10 games in a draw.', 'bronze', m.draws, 10),
    ('online_player', 'Online Player', 'Complete your first online game.', 'bronze', m.online_games, 1),
    ('online_10', 'Online Regular', 'Complete 10 online games.', 'silver', m.online_games, 10),
    ('online_50', 'Online Veteran', 'Complete 50 online games.', 'gold', m.online_games, 50),
    ('games_1', 'First Game', 'Finish your first saved game.', 'bronze', m.games, 1),
    ('games_25', 'Getting Started', 'Finish 25 saved games.', 'silver', m.games, 25),
    ('games_50', 'Regular Player', 'Finish 50 saved games.', 'gold', m.games, 50),
    ('veteran_100', 'Veteran', 'Play 100 saved games.', 'gold', m.games, 100),
    ('games_250', 'Chess Mainstay', 'Finish 250 saved games.', 'platinum', m.games, 250),
    ('checkmate_finisher_1', 'Checkmate Finisher', 'Win a game by checkmate.', 'bronze', m.checkmate_wins, 1),
    ('checkmate_finisher_5', 'Tactical Finisher', 'Win 5 games by checkmate.', 'silver', m.checkmate_wins, 5),
    ('checkmate_artist_25', 'Checkmate Artist', 'Win 25 games recorded with checkmate notation.', 'platinum', m.checkmate_wins, 25),
    ('bot_slayer_1', 'Bot Slayer', 'Win your first game against a computer opponent.', 'bronze', m.bot_wins, 1),
    ('bot_hunter_10', 'Bot Hunter', 'Win 10 games against computer opponents.', 'silver', m.bot_wins, 10),
    ('bot_crusher_50', 'Bot Crusher', 'Win 50 games against computer opponents.', 'gold', m.bot_wins, 50),
    ('castling_1', 'Castle Initiate', 'Castle in a saved game.', 'bronze', m.castling_games, 1),
    ('castling_10', 'Castle Master', 'Castle in 10 saved games.', 'silver', m.castling_games, 10),
    ('promotion_specialist_1', 'Promotion Specialist', 'Promote a pawn in a saved game.', 'gold', m.promotion_games, 1),
    ('opening_explorer_5', 'Opening Explorer', 'Play games featuring 5 different first moves.', 'silver', m.unique_openings, 5),
    ('opening_collector_10', 'Opening Collector', 'Play games featuring 10 different first moves.', 'gold', m.unique_openings, 10)
) AS b(code, name, description, tier, current_progress, goal)
WHERE EXISTS (SELECT 1 FROM target)
ORDER BY
  CASE b.tier WHEN 'bronze' THEN 1 WHEN 'silver' THEN 2 WHEN 'gold' THEN 3 ELSE 4 END,
  b.goal,
  b.name;
$function$


REVOKE EXECUTE ON FUNCTION public.cz_player_badges(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cz_player_badges(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.cz_player_badges(uuid) TO authenticated;

-- Verification:
-- SELECT count(*) FROM public.cz_player_badges('<user-uuid>'::uuid);
-- Expected: 28 achievement rows for a public profile or the caller's own profile.

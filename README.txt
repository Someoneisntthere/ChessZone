# ChessZone redesign starter

## Files
- `index.html` — app layout and screens
- `style.css` — black/red responsive design
- `script.js` — chessboard, modes, username, shared ChessVox daily puzzle with local backup puzzles, lessons, opening trainer, Supabase invitations
- `supabase-setup.sql` — database tables, policies and RPC functions

## Online play rebuild

Before using the rebuilt online match system, run `supabase-online-relay-rebuild.sql` once in Supabase SQL Editor. It creates a private-per-game ordered move log and the `cz_relay_move` RPC. ChessZone then polls this log and replays each opponent move in order; online board sync no longer relies on Supabase Realtime channel subscription. Keep the existing `supabase-setup.sql` tables, policies, and invitation RPCs.

## Install on GitHub Pages
1. Download and unzip this folder.
2. In your GitHub `chesszone` repository, upload/replace `index.html`, `style.css`, and `script.js`.
3. Open Supabase > SQL Editor > New query. Paste all of `supabase-setup.sql` and run it.
4. In Supabase, open Authentication > Providers and enable **Anonymous** sign-ins.
5. In Supabase, open Database > Publications and check that `cz_invites` and `cz_games` are included in `supabase_realtime` (the SQL tries to add them automatically).
6. Commit the files to GitHub. GitHub Pages will publish the changes.

The Supabase URL and publishable key already entered in `script.js` are the ones supplied for your ChessZone project. A publishable key is intended for browser use; never put a service-role key in website code.

## Important notes
- Username is remembered locally in the browser. The profile is synced to Supabase when connected, but this starter does not yet include password-based account recovery or a full cross-device sign-in screen.
- Online invites are sent to a registered ChessZone username. The recipient must have opened the site at least once and created a username. The invite popup appears while their page is open.
- The room-code join box is for joining a room you are already a participant in; normal friend challenges use the incoming invitation popup.
- Chess legality is checked in the browser with chess.js. The current SQL move function checks player/turn ownership but does not independently validate the submitted FEN/PGN. Do not treat this as cheat-proof competitive play yet.
- Daily puzzle source: Chess.com's public Published Data API (`https://api.chess.com/pub/puzzle`), which returns the same current daily puzzle to all players. ChessZone links to the source puzzle as requested by Chess.com.
- Rated practice puzzles: the independently hosted Chess Puzzle API (`https://chess.mauriulloa.com`), a read-only service using a curated CC0 database. It does not depend on the Lichess website or live Lichess API being online. If it fails, ChessZone tries Chess.com's random public puzzle endpoint.
- Practice difficulty bands: beginner (400–999), novice (1000–1399), intermediate (1400–1799), advanced (1800–2199), expert (2200+). Every returned puzzle position and complete solution line is validated with chess.js before display.
- Daily and practice puzzle counts/streaks are saved in the current browser. They are not yet synced between devices.
- The Learn area now presents 100 topic-specific reading lessons with a distinct knowledge-check question and four answer choices per lesson. The course difficulty advances through five bands. Lesson progress is saved locally.
- Computer opponent is a simple starter opponent, not a strong chess engine.

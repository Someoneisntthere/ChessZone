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
- Daily puzzle source: ChessVox free daily-puzzle API (`https://chessvox.com/daily-puzzle`), one shared UTC puzzle each day. If it is unavailable, ChessZone loads a built-in puzzle selected by UTC day.
- The current offline practice path contains 10 bundled puzzles rated from beginner to advanced. Puzzle attempts and daily streaks are saved in the current browser on that device; they are not yet synced between devices.
- The Learn section contains the existing 100-lesson course and interactive board tasks. Some task patterns are reused across lessons and still need a separate content pass for fully unique exercises.
- Computer opponent is a simple starter opponent, not a strong chess engine.

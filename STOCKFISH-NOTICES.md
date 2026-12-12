# ChessZone computer engine notices

ChessZone uses the unmodified Stockfish.js 19.0.2 lite single-threaded WebAssembly browser engine for computer opponents.

- Upstream browser build and source: https://github.com/nmrugg/stockfish.js
- Upstream Stockfish engine: https://github.com/official-stockfish/Stockfish
- Pinned browser package: https://www.npmjs.com/package/stockfish/v/19.0.2
- License: GNU General Public License, version 3 (GPL-3.0): https://www.gnu.org/licenses/gpl-3.0.html
- Runtime files are loaded from the pinned jsDelivr npm package URL in `script.js`; the engine runs in a Web Worker and the WebAssembly binary is fetched by that worker.
- ChessZone's bot-selection, difficulty, fallback and celebration code is original project code and is not part of Stockfish.

Stockfish is free software distributed without warranty. See the upstream source repository and GPL-3.0 license for the complete corresponding source and license terms.

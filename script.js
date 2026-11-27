"use strict";

// CHESSZONE GAME ENGINE
// chess.js is loaded before this file from index.html.

const board = document.getElementById("board");
const statusBox = document.getElementById("status");
const historyBox = document.getElementById("history");
const moveCountBox = document.getElementById("moveCount");

if (typeof Chess === "undefined") {
  statusBox.textContent =
    "Chess engine could not load. Check your internet connection and refresh.";
  throw new Error("Chess.js did not load.");
}

const game = new Chess();

const pieceImages = {
  wK: "wK", wQ: "wQ", wR: "wR",
  wB: "wB", wN: "wN", wP: "wP",
  bK: "bK", bQ: "bQ", bR: "bR",
  bB: "bB", bN: "bN", bP: "bP"
};

const pieceSymbols = {
  wK: "♔", wQ: "♕", wR: "♖",
  wB: "♗", wN: "♘", wP: "♙",
  bK: "♚", bQ: "♛", bR: "♜",
  bB: "♝", bN: "♞", bP: "♟"
};

const pieceValues = {
  p: 10,
  n: 30,
  b: 32,
  r: 50,
  q: 90,
  k: 900
};

let selected = null;
let targets = [];
let flipped = false;
let computerThinking = false;
let resultRecorded = false;
let computerTimer = null;

let stats = {
  games: 0,
  wins: 0,
  losses: 0,
  draws: 0
};

// LOAD SAVED STATISTICS
try {
  const saved = JSON.parse(
    localStorage.getItem("chesszone-stats") || "{}"
  );

  stats = { ...stats, ...saved };
} catch (error) {
  console.warn("Could not load saved statistics.");
}

function saveStats() {
  try {
    localStorage.setItem(
      "chesszone-stats",
      JSON.stringify(stats)
    );
  } catch (error) {
    console.warn("Could not save statistics.");
  }

  updateProfile();
}

function updateProfile() {
  document.getElementById("games").textContent = stats.games;
  document.getElementById("wins").textContent = stats.wins;
  document.getElementById("losses").textContent = stats.losses;
  document.getElementById("draws").textContent = stats.draws;
}

function recordResult() {
  if (resultRecorded) return;

  resultRecorded = true;
  stats.games++;

  if (game.in_checkmate()) {
    // The player is White. If Black is to move, White won.
    if (game.turn() === "b") {
      stats.wins++;
    } else {
      stats.losses++;
    }
  } else {
    stats.draws++;
  }

  saveStats();
}

// DRAW THE BOARD
function renderBoard() {
  board.innerHTML = "";

  const files = flipped
    ? "hgfedcba"
    : "abcdefgh";

  const ranks = flipped
    ? "12345678"
    : "87654321";

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const square = files[f] + ranks[r];
      const piece = game.get(square);

      const cell = document.createElement("div");

      cell.className =
        "square " + ((r + f) % 2 === 0 ? "light" : "dark");

      cell.dataset.square = square;

      if (selected === square) {
        cell.classList.add("selected");
      }

      
if (targets.includes(square)) {
  cell.classList.add("target");

  if (piece) {
    // An opponent's piece can be captured
    cell.classList.add("capture");
    cell.classList.add("capture-move");
  } else {
    // Empty square: show the black move dot
    cell.classList.add("possible-move");
  }
}


      if (piece) {
        const name = piece.color + piece.type.toUpperCase();

        const img = document.createElement("img");
        img.className = "piece-image";
        img.alt = name;
        img.draggable = false;

        img.src =
          "https://chessboardjs.com/img/chesspieces/wikipedia/" +
          name + ".png";

        // Use Unicode if an image cannot be downloaded.
        img.onerror = function () {
          const fallback = document.createElement("span");
          fallback.textContent = pieceSymbols[name];
          fallback.style.fontSize = "clamp(25px, 6vw, 65px)";
          cell.replaceChild(fallback, img);
        };

        cell.appendChild(img);
      }

      cell.addEventListener("click", () => clickSquare(square));
      board.appendChild(cell);
    }
  }
}

// GAME STATUS AND HISTORY
function renderInfo() {
  const moves = game.history();

  historyBox.innerHTML = "";

  if (!moves.length) {
    const empty = document.createElement("span");
    empty.className = "empty-history";
    empty.textContent = "Your moves will appear here.";
    historyBox.appendChild(empty);
  } else {
    for (let i = 0; i < moves.length; i += 2) {
      const row = document.createElement("div");
      row.textContent =
        (Math.floor(i / 2) + 1) + ". " +
        moves[i] + (moves[i + 1] ? "   " + moves[i + 1] : "");
      historyBox.appendChild(row);
    }
  }

  moveCountBox.textContent = moves.length;

  if (game.in_checkmate()) {
    statusBox.textContent =
      "Checkmate! " +
      (game.turn() === "b" ? "You win!" : "Computer wins!");
    recordResult();
  } else if (game.in_stalemate()) {
    statusBox.textContent = "Draw — stalemate!";
    recordResult();
  } else if (game.in_draw()) {
    statusBox.textContent = "Game drawn!";
    recordResult();
  } else if (computerThinking) {
    statusBox.textContent = "🤖 Computer is thinking...";
  } else {
    statusBox.textContent =
      (game.turn() === "w" ? "Your turn — White" : "Black to move") +
      (game.in_check() ? " — CHECK!" : "");
  }
}

function render() {
  renderBoard();
  renderInfo();
}

// PLAYER MOVES
function clickSquare(square) {
  if (computerThinking || game.game_over() || game.turn() !== "w") {
    return;
  }

  // Move to a highlighted square.
  if (selected && targets.includes(square)) {
    const piece = game.get(selected);

    let promotion = "q";

    if (
      piece &&
      piece.type === "p" &&
      square[1] === "8"
    ) {
      const answer = prompt(
        "Promote your pawn to: Queen (q), Rook (r), Bishop (b), Knight (n)",
        "q"
      );

      if (answer === null) return;

      promotion = answer.toLowerCase();

      if (!["q", "r", "b", "n"].includes(promotion)) {
        promotion = "q";
      }
    }

    const move = game.move({
      from: selected,
      to: square,
      promotion: promotion
    });

    selected = null;
    targets = [];

    if (move) {
      render();

      if (!game.game_over()) {
        computerMove();
      }
    }

    return;
  }

  const piece = game.get(square);

  if (piece && piece.color === "w") {
    selected = square;

    targets = game.moves({
      square: square,
      verbose: true
    }).map(move => move.to);
  } else {
    selected = null;
    targets = [];
  }

  render();
}

// COMPUTER OPPONENT
function computerMove() {
  if (game.game_over() || game.turn() !== "b") return;

  computerThinking = true;
  selected = null;
  targets = [];
  render();

  computerTimer = setTimeout(() => {
    const moves = game.moves({ verbose: true });

    if (!moves.length) {
      computerThinking = false;
      render();
      return;
    }

    const difficulty =
      document.getElementById("difficulty").value;

    let bestMove = null;
    let bestScore = -Infinity;

    for (const move of moves) {
      game.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      let score = 0;

      if (game.in_checkmate()) {
        score += 10000;
      }

      if (game.in_check()) {
        score += 7;
      }

      if (move.captured) {
        score += pieceValues[move.captured] || 0;
      }

      if (move.promotion) {
        score += pieceValues[move.promotion] || 0;
      }

      // Prefer moving pieces toward the centre.
      const file = move.to.charCodeAt(0) - 97;
      const rank = Number(move.to[1]) - 1;
      const centre = 7 - (
        Math.abs(3.5 - file) + Math.abs(3.5 - rank)
      );

      score += centre * 0.5;

      game.undo();

      const randomAmount =
        difficulty === "easy" ? 30 :
        difficulty === "medium" ? 12 : 3;

      score += Math.random() * randomAmount;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    if (bestMove) {
      game.move({
        from: bestMove.from,
        to: bestMove.to,
        promotion: bestMove.promotion || "q"
      });
    }

    computerThinking = false;
    computerTimer = null;
    selected = null;
    targets = [];

    render();
  }, 450);
}

// NEW GAME
document.getElementById("newGame").addEventListener("click", () => {
  if (computerTimer) {
    clearTimeout(computerTimer);
    computerTimer = null;
  }

  game.reset();
  selected = null;
  targets = [];
  computerThinking = false;
  resultRecorded = false;

  render();
});

// UNDO PLAYER AND COMPUTER MOVES
document.getElementById("undo").addEventListener("click", () => {
  if (computerTimer) {
    clearTimeout(computerTimer);
    computerTimer = null;
  }

  computerThinking = false;

  if (game.history().length > 0) {
    game.undo();

    if (game.turn() === "b") {
      game.undo();
    }
  }

  selected = null;
  targets = [];
  resultRecorded = false;

  render();
});

// FLIP BOARD
document.getElementById("flip").addEventListener("click", () => {
  flipped = !flipped;
  renderBoard();
});

// NAVIGATION
function openPage(pageName) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.toggle("active", page.id === pageName);
  });

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName
    );
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", event => {
    event.preventDefault();
    openPage(button.dataset.page);
  });
});

// START CHESSZONE
updateProfile();
render();

/* =========================================
   CHESSZONE: PUZZLES, LEARN & PROFILE
========================================= */


/* =====================================================
   CHESSZONE ELITE - PUZZLES, LEARN & PLAYER PROFILE
   Keeps your existing chess game intact.
===================================================== */

(() => {
  const KEY = "chesszone_elite_v2";

  const defaults = {
    username: "Chess Player",
    xp: 0,
    puzzlesSolved: 0,
    puzzlesAttempted: 0,
    correctAnswers: 0,
    bestStreak: 0,
    currentStreak: 0,
    lessonsCompleted: [],
    gamesPlayed: 0,
    wins: 0,
    losses: 0
  };

  let data;
  try {
    data = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    data = { ...defaults };
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  const puzzles = [
    {
      title: "Win the Queen",
      level: "Beginner",
      points: 10,
      category: "Tactics",
      question: "Your opponent has left their queen undefended. What should you do?",
      options: ["Capture the queen", "Move your pawn", "Move your king"],
      answer: 0,
      hint: "Look for the most valuable piece you can safely capture.",
      explanation: "Excellent! Winning a queen is a huge material advantage."
    },
    {
      title: "King Under Attack",
      level: "Beginner",
      points: 10,
      category: "Basics",
      question: "What does it mean when your king is attacked?",
      options: ["Check", "Castling", "Promotion"],
      answer: 0,
      hint: "It is a warning that your king must be protected.",
      explanation: "Correct! When your king is attacked, it is in check."
    },
    {
      title: "The Knight",
      level: "Beginner",
      points: 10,
      category: "Basics",
      question: "How does a knight move?",
      options: ["In a straight line", "In an L-shape", "Diagonally only"],
      answer: 1,
      hint: "Think of two squares in one direction and one to the side.",
      explanation: "Correct! Knights move in an L-shape and can jump over pieces."
    },
    {
      title: "Find the Fork",
      level: "Intermediate",
      points: 20,
      category: "Tactics",
      question: "A knight attacks the enemy king and queen at the same time. What is this called?",
      options: ["Pin", "Fork", "Skewer"],
      answer: 1,
      hint: "One piece attacks two or more targets at once.",
      explanation: "Correct! A fork attacks multiple pieces simultaneously."
    },
    {
      title: "Protect Your King",
      level: "Intermediate",
      points: 20,
      category: "Strategy",
      question: "Which special move moves both your king and rook?",
      options: ["Castling", "En passant", "Promotion"],
      answer: 0,
      hint: "It is often used to make your king safer.",
      explanation: "Correct! Castling helps protect your king and develop your rook."
    },
    {
      title: "Pawn Promotion",
      level: "Intermediate",
      points: 20,
      category: "Basics",
      question: "What can a pawn become when it reaches the opposite end?",
      options: ["Only a king", "A queen, rook, bishop or knight", "Nothing"],
      answer: 1,
      hint: "Most players choose the strongest piece.",
      explanation: "Correct! A pawn can promote to a queen, rook, bishop or knight."
    },
    {
      title: "The Pin",
      level: "Advanced",
      points: 30,
      category: "Tactics",
      question: "What is a pin in chess?",
      options: [
        "A piece is unable to move safely because moving exposes a more valuable piece",
        "A pawn moves two squares",
        "The king and rook castle"
      ],
      answer: 0,
      hint: "Imagine a bishop attacking a knight in front of the king.",
      explanation: "Correct! A pinned piece cannot move without exposing something more valuable."
    },
    {
      title: "Control the Center",
      level: "Advanced",
      points: 30,
      category: "Strategy",
      question: "Why is controlling the center important?",
      options: [
        "It makes pieces more active and gives them more mobility",
        "It automatically wins the game",
        "It prevents castling"
      ],
      answer: 0,
      hint: "Think about how many squares your pieces can reach.",
      explanation: "Correct! Central control gives your pieces more space and influence."
    }
  ];

  const lessons = [
    {
      title: "Meet the Chess Pieces",
      category: "Beginner",
      time: "3 min",
      content: [
        "The king moves one square in any direction.",
        "The queen moves any distance horizontally, vertically or diagonally.",
        "The rook moves horizontally and vertically.",
        "The bishop moves diagonally.",
        "The knight moves in an L-shape and can jump over pieces.",
        "The pawn usually moves forward and captures diagonally."
      ],
      quiz: "Which piece can jump over other pieces?",
      options: ["Bishop", "Knight", "Rook"],
      answer: 1
    },
    {
      title: "Understanding Check",
      category: "Beginner",
      time: "4 min",
      content: [
        "Check means your king is under attack.",
        "You must get out of check immediately.",
        "You can move your king, capture the attacking piece, or block the attack when possible.",
        "You may never make a move that leaves your own king in check."
      ],
      quiz: "Can you ignore a check?",
      options: ["Yes", "No", "Only with a pawn"],
      answer: 1
    },
    {
      title: "Castling Like a Pro",
      category: "Intermediate",
      time: "4 min",
      content: [
        "Castling is a special move involving your king and a rook.",
        "The king moves two squares toward the rook.",
        "The rook moves to the square next to the king.",
        "Neither piece may have moved before.",
        "The king cannot castle out of check, through check, or into check."
      ],
      quiz: "Which two pieces are involved in castling?",
      options: ["King and queen", "King and rook", "Rook and bishop"],
      answer: 1
    },
    {
      title: "Master Chess Tactics",
      category: "Intermediate",
      time: "5 min",
      content: [
        "A fork attacks two or more enemy pieces at once.",
        "A pin makes it dangerous for a piece to move.",
        "A skewer attacks a valuable piece, forcing it to move and exposing another piece.",
        "Always look for checks, captures and threats before choosing your move."
      ],
      quiz: "What does a fork do?",
      options: ["Attacks multiple targets", "Protects a pawn", "Moves the king"],
      answer: 0
    },
    {
      title: "Build a Winning Strategy",
      category: "Advanced",
      time: "6 min",
      content: [
        "Control the center of the board.",
        "Develop your knights and bishops early.",
        "Keep your king safe.",
        "Avoid moving the same piece repeatedly without a reason.",
        "Before every move, ask what your opponent is threatening."
      ],
      quiz: "What should you generally do early in the game?",
      options: ["Develop your pieces", "Move your queen repeatedly", "Ignore the center"],
      answer: 0
    }
  ];

  const achievements = [
    { name: "First Steps", icon: "🌱", description: "Complete your first puzzle.", test: () => data.puzzlesSolved >= 1 },
    { name: "Puzzle Hunter", icon: "🧩", description: "Solve 5 puzzles.", test: () => data.puzzlesSolved >= 5 },
    { name: "Tactical Genius", icon: "🧠", description: "Solve 10 puzzles.", test: () => data.puzzlesSolved >= 10 },
    { name: "Perfect Focus", icon: "🔥", description: "Reach a 5-puzzle streak.", test: () => data.bestStreak >= 5 },
    { name: "Student", icon: "📚", description: "Complete your first lesson.", test: () => data.lessonsCompleted.length >= 1 },
    { name: "Chess Scholar", icon: "🎓", description: "Complete every lesson.", test: () => data.lessonsCompleted.length >= lessons.length }
  ];

  const old = document.getElementById("cz-panel");
  if (old) old.remove();

  const style = document.createElement("style");
  style.textContent = `
    #cz-panel {
      position:fixed; inset:0; z-index:999999;
      display:none; overflow-y:auto;
      background:#07100c; color:#f0f7f1;
      font-family:inherit;
    }
    #cz-panel.open { display:block; }
    #cz-panel * { box-sizing:border-box; }
    .cz-shell { max-width:1050px; margin:auto; padding:24px 20px 60px; }
    .cz-nav {
      display:flex; justify-content:space-between; align-items:center;
      gap:12px; border-bottom:1px solid #25392c;
      padding-bottom:18px; flex-wrap:wrap;
    }
    .cz-brand { font-size:19px; font-weight:900; letter-spacing:1px; }
    .cz-brand span { color:#77d596; }
    .cz-close {
      background:#1b2b21; color:white; border:1px solid #354d3c;
      border-radius:10px; padding:10px 15px; cursor:pointer;
    }
    .cz-tabs { display:flex; gap:8px; flex-wrap:wrap; margin:22px 0; }
    .cz-tab {
      background:#14231a; color:#c8d7cb; border:1px solid #304737;
      border-radius:10px; padding:11px 17px; cursor:pointer;
    }
    .cz-tab.active { background:#75d394; color:#092013; border-color:#75d394; font-weight:800; }
    .cz-hero {
      background:linear-gradient(120deg,#193c29,#10251a 65%,#142b20);
      border:1px solid #31543c; border-radius:20px;
      padding:28px; margin-bottom:20px;
    }
    .cz-eyebrow { color:#8dd9a3; font-size:12px; font-weight:900; letter-spacing:2px; }
    .cz-heading { font-size:clamp(28px,5vw,43px); font-weight:900; margin:10px 0; }
    .cz-muted { color:#aabdaf; line-height:1.7; }
    .cz-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:15px; }
    .cz-card {
      background:#111e16; border:1px solid #2a4031;
      border-radius:17px; padding:21px; margin-bottom:15px;
    }
    .cz-card h3 { margin-top:7px; }
    .cz-statgrid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
    .cz-stat { background:#17271c; border:1px solid #2d4634; border-radius:14px; padding:17px; }
    .cz-stat strong { display:block; font-size:27px; color:#86dda0; margin-bottom:5px; }
    .cz-button {
      border:1px solid #3c5944; border-radius:11px;
      background:#203729; color:#f2f8f3;
      padding:13px 15px; cursor:pointer; font-size:14px;
      text-align:left; width:100%; margin:6px 0;
      transition:background .15s,transform .15s;
    }
    .cz-button:hover { background:#2b4a35; transform:translateY(-1px); }
    .cz-primary {
      background:#79d696; color:#092013; border:0;
      border-radius:11px; padding:13px 18px;
      cursor:pointer; font-weight:900; margin-top:10px;
    }
    .cz-primary:hover { background:#9cebb2; }
    .cz-secondary {
      background:#203729; color:white; border:1px solid #45614b;
      border-radius:11px; padding:12px 16px; cursor:pointer; margin:6px 5px 0 0;
    }
    .cz-progress { height:9px; border-radius:20px; background:#293b2e; overflow:hidden; }
    .cz-progress span { display:block; height:100%; background:#79d696; border-radius:20px; }
    .cz-pill {
      display:inline-block; padding:5px 10px; border-radius:30px;
      background:#203a29; color:#a8e8b8; font-size:12px; font-weight:800;
    }
    .cz-feedback { padding:15px; border-radius:12px; margin-top:14px; line-height:1.6; }
    .cz-good { background:#153e27; border:1px solid #32774a; color:#b9f4c9; }
    .cz-bad { background:#402323; border:1px solid #774040; color:#ffd0d0; }
    .cz-input {
      width:100%; padding:13px; border-radius:10px;
      background:#09140d; color:white; border:1px solid #46604b;
      margin-top:10px; font-size:16px;
    }
    .cz-option { display:flex; justify-content:space-between; gap:12px; align-items:center; }
    .cz-achievement { display:flex; align-items:center; gap:14px; }
    .cz-achievement-icon { font-size:27px; }
    .cz-locked { opacity:.42; }
    .cz-lesson-list { display:grid; gap:12px; }
    .cz-lesson { display:flex; justify-content:space-between; gap:12px; align-items:center; }
    .cz-bigxp { font-size:38px; font-weight:900; color:#86dda0; }
    @media(max-width:650px) {
      .cz-shell { padding:15px 13px 40px; }
      .cz-grid { grid-template-columns:1fr; }
      .cz-statgrid { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .cz-hero { padding:21px; }
      .cz-heading { font-size:29px; }
    }
  `;
  document.head.appendChild(style);

  const panel = document.createElement("div");
  panel.id = "cz-panel";
  document.body.appendChild(panel);

  let page = "home";
  let difficulty = "All";
  let puzzleIndex = 0;
  let puzzleAnswered = false;
  let hintUsed = false;
  let lessonIndex = 0;
  let lessonAnswered = false;

  const esc = value => String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);

  const level = Math.floor(data.xp / 100) + 1;
  const levelXP = data.xp % 100;

  function frame(content) {
    panel.innerHTML = `
      <div class="cz-shell">
        <div class="cz-nav">
          <div class="cz-brand">♟ CHESS<span>ZONE</span> <small style="color:#90a798;font-size:10px">ELITE</small></div>
          <button class="cz-close" data-action="close">✕ Close</button>
        </div>
        <div class="cz-tabs">
          <button class="cz-tab ${page === "home" ? "active" : ""}" data-page="home">⌂ Home</button>
          <button class="cz-tab ${page === "puzzles" ? "active" : ""}" data-page="puzzles">♟ Puzzles</button>
          <button class="cz-tab ${page === "learn" ? "active" : ""}" data-page="learn">▤ Learn</button>
          <button class="cz-tab ${page === "profile" ? "active" : ""}" data-page="profile">◉ Profile</button>
        </div>
        ${content}
      </div>
    `;
    panel.classList.add("open");
  }

  function open() {
    page = "home";
    render();
  }

  function render() {
    if (page === "home") renderHome();
    if (page === "puzzles") renderPuzzles();
    if (page === "learn") renderLearn();
    if (page === "lesson") renderLesson();
    if (page === "profile") renderProfile();
  }

  function renderHome() {
    frame(`
      <div class="cz-hero">
        <div class="cz-eyebrow">WELCOME BACK TO CHESSZONE</div>
        <div class="cz-heading">Play smarter. <br>Think stronger.</div>
        <p class="cz-muted">Welcome back, ${esc(data.username)}. Your next chess achievement is waiting.</p>
        <div class="cz-bigxp">${data.xp} XP</div>
        <div class="cz-muted">LEVEL ${level} · ${levelXP}/100 XP TO NEXT LEVEL</div>
        <div class="cz-progress"><span style="width:${levelXP}%"></span></div>
      </div>

      <div class="cz-statgrid">
        <div class="cz-stat"><strong>${data.puzzlesSolved}</strong>Puzzles solved</div>
        <div class="cz-stat"><strong>${data.lessonsCompleted.length}/${lessons.length}</strong>Lessons done</div>
        <div class="cz-stat"><strong>${data.currentStreak} 🔥</strong>Current streak</div>
      </div>

      <h2 style="margin-top:30px">Your training arena</h2>
      <div class="cz-grid">
        <div class="cz-card">
          <div class="cz-eyebrow">TACTICAL TRAINING</div>
          <h2>♟ Chess Puzzles</h2>
          <p class="cz-muted">Sharpen your tactics and earn XP with chess challenges.</p>
          <button class="cz-primary" data-page="puzzles">Start Training →</button>
        </div>
        <div class="cz-card">
          <div class="cz-eyebrow">KNOWLEDGE CENTER</div>
          <h2>📚 Learn Chess</h2>
          <p class="cz-muted">Learn the rules, master tactics and improve your strategy.</p>
          <button class="cz-primary" data-page="learn">Explore Lessons →</button>
        </div>
      </div>
      <div class="cz-card">
        <div class="cz-eyebrow">YOUR JOURNEY</div>
        <h2>🏆 Player Profile</h2>
        <p class="cz-muted">Check your XP, level, achievements and progress.</p>
        <button class="cz-primary" data-page="profile">View Profile →</button>
      </div>
    `);
  }

  function getPuzzles() {
    return puzzles.filter(p => difficulty === "All" || p.level === difficulty);
  }

  function renderPuzzles() {
    const list = getPuzzles();
    if (puzzleIndex >= list.length) puzzleIndex = 0;
    const p = list[puzzleIndex];

    frame(`
      <div class="cz-eyebrow">TACTICAL TRAINING CENTER</div>
      <div class="cz-heading">Chess Puzzles</div>
      <p class="cz-muted">Solve challenges, build streaks and earn experience points.</p>

      <div class="cz-grid">
        <div class="cz-stat"><strong>${data.puzzlesSolved}</strong>Solved</div>
        <div class="cz-stat"><strong>${data.currentStreak} 🔥</strong>Current streak</div>
      </div>

      <div class="cz-card">
        <label class="cz-muted">CHOOSE DIFFICULTY</label>
        <div class="cz-tabs">
          ${["All","Beginner","Intermediate","Advanced"].map(d =>
            `<button class="cz-tab ${difficulty === d ? "active" : ""}" data-difficulty="${d}">${d}</button>`
          ).join("")}
        </div>
      </div>

      <div class="cz-card">
        <div class="cz-option">
          <span class="cz-pill">${p.level}</span>
          <span class="cz-muted">${p.points} XP</span>
        </div>
        <p class="cz-eyebrow" style="margin-top:20px">CHALLENGE ${puzzleIndex + 1} / ${list.length}</p>
        <h2>${p.title}</h2>
        <p class="cz-muted">${p.category} · Choose the best answer.</p>
        <h3 style="line-height:1.6">${p.question}</h3>
        <div id="cz-answers">
          ${p.options.map((o,i) => `<button class="cz-button" data-answer="${i}">${String.fromCharCode(65+i)}. ${o}</button>`).join("")}
        </div>
        <div id="cz-hint"></div>
        <div id="cz-feedback"></div>
        <button class="cz-secondary" data-action="hint">💡 Get a hint</button>
        <button class="cz-primary" data-action="next" style="display:none">Next Challenge →</button>
      </div>
    `);
  }

  function answerPuzzle(index) {
    if (puzzleAnswered) return;
    puzzleAnswered = true;

    const p = getPuzzles()[puzzleIndex];
    const correct = index === p.answer;
    const feedback = document.getElementById("cz-feedback");

    data.puzzlesAttempted++;

    if (correct) {
      data.puzzlesSolved++;
      data.correctAnswers++;
      data.currentStreak++;
      data.bestStreak = Math.max(data.bestStreak, data.currentStreak);
      const earned = Math.max(5, p.points - (hintUsed ? 5 : 0));
      data.xp += earned;
      feedback.className = "cz-feedback cz-good";
      feedback.innerHTML = `✓ Correct! You earned <strong>${earned} XP</strong>.<br>${p.explanation}`;
    } else {
      data.currentStreak = 0;
      feedback.className = "cz-feedback cz-bad";
      feedback.innerHTML = `✕ Not quite. ${p.explanation}`;
    }

    save();
    document.querySelectorAll("[data-answer]").forEach(b => b.disabled = true);
    document.querySelector('[data-action="next"]').style.display = "inline-block";
  }

  function renderLearn() {
    const done = data.lessonsCompleted.length;
    frame(`
      <div class="cz-eyebrow">CHESS ACADEMY</div>
      <div class="cz-heading">Learn Chess</div>
      <p class="cz-muted">From your first move to advanced strategy. Learn at your own pace.</p>
      <div class="cz-card">
        <div class="cz-option">
          <h3>Your learning journey</h3>
          <strong>${done}/${lessons.length}</strong>
        </div>
        <div class="cz-progress"><span style="width:${done/lessons.length*100}%"></span></div>
        <p class="cz-muted">${Math.round(done/lessons.length*100)}% course completed</p>
      </div>
      <div class="cz-lesson-list">
        ${lessons.map((l,i) => `
          <div class="cz-card">
            <div class="cz-option">
              <span class="cz-pill">${l.category}</span>
              <span>${data.lessonsCompleted.includes(i) ? "✓ Completed" : l.time}</span>
            </div>
            <h3>${i+1}. ${l.title}</h3>
            <p class="cz-muted">${l.content[0]}</p>
            <button class="cz-primary" data-lesson="${i}">${data.lessonsCompleted.includes(i) ? "Review Lesson" : "Start Lesson →"}</button>
          </div>
        `).join("")}
      </div>
    `);
  }

  function renderLesson() {
    const l = lessons[lessonIndex];
    frame(`
      <div class="cz-eyebrow">CHESS ACADEMY · LESSON ${lessonIndex+1}</div>
      <div class="cz-heading">${l.title}</div>
      <span class="cz-pill">${l.category} · ${l.time}</span>
      <div class="cz-card">
        <h2>What you need to know</h2>
        ${l.content.map((text,i) => `
          <p class="cz-muted" style="font-size:15px"> <strong style="color:#85d99d">${i+1}.</strong> ${text}</p>
        `).join("")}
      </div>
      <div class="cz-card">
        <div class="cz-eyebrow">QUICK KNOWLEDGE CHECK</div>
        <h3>${l.quiz}</h3>
        <div id="cz-lesson-options">
          ${l.options.map((o,i) => `<button class="cz-button" data-lesson-answer="${i}">${o}</button>`).join("")}
        </div>
        <div id="cz-lesson-feedback"></div>
      </div>
      <button class="cz-secondary" data-page="learn">← All Lessons</button>
    `);
  }

  function answerLesson(index) {
    if (lessonAnswered) return;
    lessonAnswered = true;
    const l = lessons[lessonIndex];
    const correct = index === l.answer;
    const feedback = document.getElementById("cz-lesson-feedback");

    if (correct) {
      if (!data.lessonsCompleted.includes(lessonIndex)) {
        data.lessonsCompleted.push(lessonIndex);
        data.xp += 25;
      }
      feedback.className = "cz-feedback cz-good";
      feedback.textContent = "✓ Brilliant! You earned 25 XP for this lesson.";
    } else {
      feedback.className = "cz-feedback cz-bad";
      feedback.textContent = "Not quite! Review the lesson and try again next time.";
    }

    save();
    document.querySelectorAll("[data-lesson-answer]").forEach(b => b.disabled = true);
    if (correct) {
      feedback.innerHTML += `<br><button class="cz-primary" data-action="lesson-next">Continue Learning →</button>`;
    }
  }

  function renderProfile() {
    const winRate = data.gamesPlayed ? Math.round(data.wins/data.gamesPlayed*100) : 0;

    frame(`
      <div class="cz-eyebrow">PLAYER IDENTITY</div>
      <div class="cz-heading">Your Profile</div>

      <div class="cz-hero">
        <div style="font-size:44px">♟</div>
        <h2>${esc(data.username)}</h2>
        <span class="cz-pill">LEVEL ${level}</span>
        <p class="cz-muted">${data.xp} total experience points</p>
        <div class="cz-progress"><span style="width:${levelXP}%"></span></div>
        <p class="cz-muted">${100-levelXP} XP until Level ${level+1}</p>
      </div>

      <div class="cz-statgrid">
        <div class="cz-stat"><strong>${data.xp}</strong>Total XP</div>
        <div class="cz-stat"><strong>${data.puzzlesSolved}</strong>Puzzles solved</div>
        <div class="cz-stat"><strong>${data.bestStreak} 🔥</strong>Best streak</div>
        <div class="cz-stat"><strong>${data.gamesPlayed}</strong>Games played</div>
        <div class="cz-stat"><strong>${data.wins}</strong>Wins</div>
        <div class="cz-stat"><strong>${winRate}%</strong>Win rate</div>
      </div>

      <div class="cz-card" style="margin-top:20px">
        <h2>✏️ Edit Profile</h2>
        <label class="cz-muted" for="cz-name">Your player name</label>
        <input id="cz-name" class="cz-input" maxlength="24" value="${esc(data.username)}">
        <button class="cz-primary" data-action="save-name">Save Profile</button>
      </div>

      <h2>🏆 Achievements</h2>
      <div class="cz-grid">
        ${achievements.map(a => {
          const unlocked = a.test();
          return `
            <div class="cz-card ${unlocked ? "" : "cz-locked"}">
              <div class="cz-achievement">
                <span class="cz-achievement-icon">${a.icon}</span>
                <div><strong>${a.name}</strong><p class="cz-muted">${a.description}</p>
                <small>${unlocked ? "✓ UNLOCKED" : "🔒 LOCKED"}</small></div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
      <p class="cz-muted">Your profile is saved on this browser and device.</p>
    `);
  }

  panel.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.action === "close") {
      panel.classList.remove("open");
      return;
    }

    if (button.dataset.page) {
      page = button.dataset.page;
      render();
      return;
    }

    if (button.dataset.difficulty) {
      difficulty = button.dataset.difficulty;
      puzzleIndex = 0;
      puzzleAnswered = false;
      hintUsed = false;
      renderPuzzles();
      return;
    }

    if (button.dataset.answer !== undefined) {
      answerPuzzle(Number(button.dataset.answer));
      return;
    }

    if (button.dataset.lesson !== undefined) {
      lessonIndex = Number(button.dataset.lesson);
      lessonAnswered = false;
      page = "lesson";
      render();
      return;
    }

    if (button.dataset.lessonAnswer !== undefined) {
      answerLesson(Number(button.dataset.lessonAnswer));
      return;
    }

    if (button.dataset.action === "hint") {
      if (!hintUsed && !puzzleAnswered) {
        hintUsed = true;
        document.getElementById("cz-hint").innerHTML =
          `<div class="cz-feedback cz-good">💡 ${getPuzzles()[puzzleIndex].hint}<br><small>Using a hint reduces your reward by 5 XP.</small></div>`;
      }
      return;
    }

    if (button.dataset.action === "next") {
      puzzleIndex = (puzzleIndex + 1) % getPuzzles().length;
      puzzleAnswered = false;
      hintUsed = false;
      renderPuzzles();
      return;
    }

    if (button.dataset.action === "lesson-next") {
      lessonIndex = (lessonIndex + 1) % lessons.length;
      lessonAnswered = false;
      page = "lesson";
      render();
      return;
    }

    if (button.dataset.action === "save-name") {
      const input = document.getElementById("cz-name");
      const name = input.value.trim();
      if (!name) {
        input.focus();
        return;
      }
      data.username = name.slice(0,24);
      save();
      renderProfile();
    }
  });

  // Connect the new sections to your existing navigation.
  document.addEventListener("click", event => {
    const item = event.target.closest("button, a");
    if (!item || panel.contains(item)) return;

    const label = item.textContent.trim().toLowerCase();
    let destination = null;

    if (label.includes("puzzle")) destination = "puzzles";
    else if (label === "learn" || label.includes("learn chess")) destination = "learn";
    else if (label.includes("profile")) destination = "profile";

    if (destination) {
      event.preventDefault();
      event.stopImmediatePropagation();
      page = destination;
      render();
    }
  }, true);

  save();
})();

const SUPABASE_URL = "https://lltjxmtmnhggbcjgjomt.supabase.co";
const SUPABASE_KEY = "sb_publishable_ANnW5ZEzuPm0TQQS0fR_zQ_Nwp1wa8f";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let chessPlayerId = null;

async function connectChessPlayer() {
  const { data, error } = await supabaseClient.auth.signInAnonymously();

  if (error) {
    console.error("ChessZone login error:", error.message);
    alert("Could not connect to online play. Please try again.");
    return;
  }

  chessPlayerId = data.user.id;
  console.log("ChessZone player connected!");
}

connectChessPlayer();

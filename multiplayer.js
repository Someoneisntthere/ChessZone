/* CHESSZONE MULTIPLAYER ADD-ON
   Loads after the existing script.js. The original chess engine and training
   features remain in script.js. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const panel = $("multiplayer-panel");
  if (!panel) return;

  const originalClickSquare = clickSquare;
  let mode = "computer";           // computer | local | online
  let playerColor = "w";
  let roomId = null;
  let roomChannel = null;
  let syncing = false;
  let onlineBusy = false;

  const modeButtons = {
    computer: $("modeComputer"),
    local: $("modeLocal"),
    online: $("modeOnline")
  };

  function setMessage(message, kind = "") {
    const box = $("mp-message");
    if (!box) return;
    box.textContent = message;
    box.className = "mp-message" + (kind ? " " + kind : "");
  }

  function showMode(nextMode) {
    mode = nextMode;
    Object.entries(modeButtons).forEach(([name, button]) => {
      button.classList.toggle("active", name === mode);
    });
    $("mp-local-options").hidden = mode !== "local";
    $("mp-online-options").hidden = mode !== "online";
    $("modeInfo").textContent =
      mode === "computer" ? "Player vs Computer" :
      mode === "local" ? "Same-device multiplayer" : "Online multiplayer";
    if (mode === "computer") {
      playerColor = "w";
      flipped = false;
      $("colorInfo").textContent = "White";
      updatePlayerCards("Chess Computer", "Computer opponent · Black", "BOT",
                       "Guest Player", "You · White", "YOU");
      render();
    }
  }

  function updatePlayerCards(topName, topSub, topTag, bottomName, bottomSub, bottomTag) {
    const cards = document.querySelectorAll(".board-column .player-card");
    if (cards.length < 2) return;
    cards[0].querySelector(".player-details strong").textContent = topName;
    cards[0].querySelector(".player-details span").textContent = topSub;
    cards[0].querySelector(".player-tag").textContent = topTag;
    cards[1].querySelector(".player-details strong").textContent = bottomName;
    cards[1].querySelector(".player-details span").textContent = bottomSub;
    cards[1].querySelector(".player-tag").textContent = bottomTag;
    cards[0].querySelector(".avatar").textContent = mode === "online" ? "♟" : "👤";
    cards[1].querySelector(".avatar").textContent = mode === "online" ? "👤" : "👥";
  }

  function colorName(color) {
    return color === "w" ? "White" : "Black";
  }

  function chooseColor(value) {
    return value === "random" ? (Math.random() < 0.5 ? "w" : "b") : value;
  }

  function updatePlayerPresentation() {
    const opponentColor = playerColor === "w" ? "b" : "w";
    $("colorInfo").textContent = colorName(playerColor);
    if (mode === "local") {
      updatePlayerCards("Black player", "Local player · Black", "PLAYER 2",
                        "White player", "Local player · White", "PLAYER 1");
    } else if (mode === "online") {
      const myName = "You (" + colorName(playerColor) + ")";
      const otherName = "Friend (" + colorName(opponentColor) + ")";
      if (playerColor === "w") {
        updatePlayerCards(otherName, "Opponent · Black", "FRIEND",
                          myName, "You · White", "YOU");
      } else {
        updatePlayerCards(myName, "You · Black", "YOU",
                          otherName, "Opponent · White", "FRIEND");
      }
    }
  }

  function renderMultiplayerInfo() {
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
        row.textContent = (Math.floor(i / 2) + 1) + ". " +
          moves[i] + (moves[i + 1] ? "   " + moves[i + 1] : "");
        historyBox.appendChild(row);
      }
    }
    moveCountBox.textContent = moves.length;

    if (game.in_checkmate()) {
      statusBox.textContent = "Checkmate! " +
        (game.turn() === "w" ? "Black wins!" : "White wins!");
    } else if (game.in_stalemate()) {
      statusBox.textContent = "Draw — stalemate!";
    } else if (game.in_draw()) {
      statusBox.textContent = "Game drawn!";
    } else {
      const side = game.turn();
      let prefix = mode === "local" ? colorName(side) + " to move" :
        mode === "online" ? (side === playerColor ? "Your turn" : "Friend's turn") :
        (side === "w" ? "Your turn — White" : "Black to move");
      statusBox.textContent = prefix + (game.in_check() ? " — CHECK!" : "");
    }
  }

  // Override the shared renderer's information function only in multiplayer.
  const originalRenderInfo = renderInfo;
  renderInfo = function () {
    if (mode === "computer") return originalRenderInfo();
    renderMultiplayerInfo();
  };

  function clearSelection() {
    selected = null;
    targets = [];
  }

  function finishPromotion(piece, square) {
    let promotion = "q";
    if (piece && piece.type === "p" &&
        ((piece.color === "w" && square[1] === "8") ||
         (piece.color === "b" && square[1] === "1"))) {
      const answer = prompt(
        "Promote your pawn to: Queen (q), Rook (r), Bishop (b), Knight (n)",
        "q"
      );
      if (answer === null) return null;
      promotion = answer.toLowerCase();
      if (!["q", "r", "b", "n"].includes(promotion)) promotion = "q";
    }
    return promotion;
  }

  
async function sendOnlineMove() {
  if (!roomId || syncing) return;

  syncing = true;
  onlineBusy = true;
  setMessage("Sending your move…");

  const movedColor = game.turn() === "w" ? "b" : "w";

  try {
     const { data: authData, error: authError } = await supabaseClient.auth.getUser();
console.log("RPC AUTH USER:", authData?.user?.id, authError);
console.log("WHITE PLAYER:", whitePlayer);
    const { error } = await supabaseClient.rpc("make_chess_move", {
      p_room_id: roomId,
      p_fen: game.fen(),
      p_pgn: game.pgn(),
      p_current_turn: movedColor,
      p_status: game.game_over() ? "finished" : "playing"
    });

    if (error) {
  console.error("MOVE SAVE ERROR:", error);
  alert("MOVE ERROR: " + error.message + "\nDETAILS: " + (error.details || "") + "\nHINT: " + (error.hint || ""));
  throw error;
}

    setMessage("Move saved! Waiting for your friend.", "success");
  } catch (error) {
    game.undo();
    render();
    setMessage("Move was not saved: " + error.message, "error");
  } finally {
    syncing = false;
    onlineBusy = false;
  }
}

function multiplayerClickSquare(square) {
  if (mode === "computer") {
    originalClickSquare(square);
    return;
  }

  if (game.game_over() || onlineBusy) return;
  if (mode === "online" && (!roomId || game.turn() !== playerColor)) return;

  if (selected && targets.includes(square)) {
    const piece = game.get(selected);
    const promotion = finishPromotion(piece, square);
    if (!promotion) return;

    const move = game.move({
      from: selected,
      to: square,
      promotion: promotion
    });

    clearSelection();

    if (move) {
      render();
      if (mode === "online") {
        sendOnlineMove();
      }
    }
    return;
  }

  const piece = game.get(square);

  if (piece && piece.color === game.turn()) {
    selected = square;
    targets = game.moves({
      square: square,
      verbose: true
    }).map(move => move.to);
  } else {
    clearSelection();
  }

  render();
}

  // Existing board click listeners resolve this function name at click time.
  clickSquare = multiplayerClickSquare;

  async function ensurePlayer() {
    if (typeof supabaseClient === "undefined") {
      throw new Error("Supabase did not load. Check the Supabase script in index.html.");
    }
    const { data: sessionData, error: sessionError } =
      await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session && sessionData.session.user) {
      chessPlayerId = sessionData.session.user.id;
      return chessPlayerId;
    }
    const { data, error } = await supabaseClient.auth.signInAnonymously();
    if (error) throw error;
    chessPlayerId = data.user.id;
    return chessPlayerId;
  }

  function makeRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let result = "";
    for (let i = 0; i < 6; i++) result += chars[Math.floor(Math.random() * chars.length)];
    return result;
  }

  function showRoom(room) {
     alert("SHOWROOM IS RUNNING");
    roomId = room.id;
    $("room-details").hidden = false;
    $("roomCodeDisplay").textContent = room.id;
    $("roomCode").value = room.id;
    playerColor = room.player_color || room.color || playerColor;
    console.log("CHESSZONE CHECK:", {
  myPlayerId: chessPlayerId,
  myColor: playerColor,
  whitePlayer: room.white_player,
  blackPlayer: room.black_player
});
    game.reset();
    if (room.pgn) game.load_pgn(room.pgn);
    else if (room.fen) game.load(room.fen);
    flipped = playerColor === "b";
    clearSelection();
    updatePlayerPresentation();
    render();
    listenToRoom();
  }

  function listenToRoom() {
    if (roomChannel) {
      supabaseClient.removeChannel(roomChannel);
      roomChannel = null;
    }
    roomChannel = supabaseClient
      .channel("chess-room-" + roomId)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "chess_rooms",
        filter: "id=eq." + roomId
      }, payload => {
        const row = payload.new;
        if (!row || row.id !== roomId) return;
        if (row.pgn !== game.pgn()) {
          game.reset();
          if (row.pgn) game.load_pgn(row.pgn);
          else if (row.fen) game.load(row.fen);
          clearSelection();
          render();
        }
        if (row.status === "playing") {
          setMessage("Connected. Room " + roomId + " is live.", "success");
        } else if (row.status === "finished") {
          setMessage("This game has finished.", "success");
        }
      })
      .subscribe((state) => {
        if (state === "SUBSCRIBED") {
          setMessage("Live connection active. Share the room code with your friend.", "success");
        } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
          setMessage("Live updates could not connect. Check Realtime is enabled.", "error");
        }
      });
  }

  async function createRoom() {
    const button = $("createRoom");
    button.disabled = true;
    setMessage("Creating your room…");
    try {
      await ensurePlayer();
      const requested = $("onlineColor").value;
      const code = makeRoomCode();
      const { data, error } = await supabaseClient.rpc("create_chess_room", {
        p_room_id: code,
        p_color: requested,
        p_fen: game.fen()
      });
      if (error) throw error;
      const room = data;
      if (!room || !room.id) throw new Error("The room was created but no room details were returned.");
      showRoom(room);
      setMessage("Room created! Share code " + room.id + " with your friend.", "success");
    } catch (error) {
      setMessage(error.message || "Could not create the room.", "error");
    } finally {
      button.disabled = false;
    }
  }

  async function joinRoom() {
    const button = $("joinRoom");
    const code = $("roomCode").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setMessage("Enter the six-character room code.", "error");
      return;
    }
    button.disabled = true;
    setMessage("Joining room…");
    try {
      await ensurePlayer();
      const { data, error } = await supabaseClient.rpc("join_chess_room", {
        p_room_id: code,
        p_color: $("onlineColor").value
      });
      if (error) throw error;
      if (!data || !data.id) throw new Error("Room could not be joined.");
      showRoom(data);
      setMessage("Joined room " + code + ". Your game is live!", "success");
    } catch (error) {
      setMessage(error.message || "Could not join that room.", "error");
    } finally {
      button.disabled = false;
    }
  }

  function leaveRoom() {
    if (roomChannel) {
      supabaseClient.removeChannel(roomChannel);
      roomChannel = null;
    }
    roomId = null;
    $("room-details").hidden = true;
    game.reset();
    clearSelection();
    mode = "online";
    flipped = false;
    render();
    setMessage("You left the online game. Create or join another room.");
  }

  modeButtons.computer.addEventListener("click", () => {
    if (roomId) leaveRoom();
    showMode("computer");
  });
  modeButtons.local.addEventListener("click", () => {
    if (roomId) leaveRoom();
    showMode("local");
  });
  modeButtons.online.addEventListener("click", () => showMode("online"));

  $("startLocal").addEventListener("click", () => {
    playerColor = chooseColor($("localColor").value);
    game.reset();
    clearSelection();
    flipped = playerColor === "b";
    showMode("local");
    updatePlayerPresentation();
    render();
    setMessage("Same-device game started. White moves first.", "success");
  });

  $("createRoom").addEventListener("click", createRoom);
  $("joinRoom").addEventListener("click", joinRoom);
  $("leaveRoom").addEventListener("click", leaveRoom);
  $("copyRoomCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(roomId || "");
      setMessage("Room code copied!", "success");
    } catch {
      setMessage("Your room code is " + (roomId || ""), "success");
    }
  });
  $("roomCode").addEventListener("input", event => {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  });

  // Intercept the existing New Game and Undo buttons only in friend modes.
  $("newGame").addEventListener("click", event => {
    if (mode === "computer") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (mode === "online") {
      setMessage("For an online rematch, leave this room and create a new one.");
      return;
    }
    game.reset();
    clearSelection();
    resultRecorded = false;
    render();
    setMessage("New same-device game started.", "success");
  }, true);

  $("undo").addEventListener("click", event => {
    if (mode === "computer") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (mode === "online") {
      setMessage("Undo is disabled in online games so both boards stay in sync.");
      return;
    }
    if (game.history().length) game.undo();
    clearSelection();
    render();
  }, true);

  // The original script performs anonymous sign-in. Ensure a session exists
  // before the user attempts to create or join a room.
  ensurePlayer().then(() => {
    setMessage("Connected to ChessZone online services.", "success");
  }).catch(error => {
    setMessage("Online sign-in problem: " + (error.message || error), "error");
  });

  showMode("computer");
})();

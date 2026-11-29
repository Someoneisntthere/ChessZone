/* ChessZone redesign. Set your Supabase URL and publishable key below. */
(() => {
  "use strict";
  const SUPABASE_URL = "https://lltjxmtmnhggbcjgjomt.supabase.co";
  const SUPABASE_KEY = "sb_publishable_ANnW5ZEzuPm0TQQS0fR_zQ_Nwp1wa8f";
  const $ = id => document.getElementById(id);
  let supabase = null, user = null, username = localStorage.getItem("cz_username") || "", movePending = false;
  let game = new Chess(), mode = "computer", selected = null, legalTargets = [], flipped = false, roomId = null, gameChannel = null, inviteChannel = null, pendingInvite = null, onlineColor = null;
  let puzzleIndex = 0, puzzleScore = Number(localStorage.getItem("cz_puzzles") || 0), puzzleGame = null, puzzleSelected = null, lessonIndex = 0, lessonGame = null, currentLesson = 0;
  let wins = Number(localStorage.getItem("cz_wins") || 0), xp = Number(localStorage.getItem("cz_xp") || 0);
  const openings = [
    {name:"Sicilian Defence",items:[
      {name:"Closed Sicilian",level:"Beginner",line:["e2e4","c7c5","b1c3","b8c6","g2g3","g7g6","f1g2"],notes:["White claims the centre with the king's pawn.","Black challenges the centre from the c-file.","White develops the knight without opening the centre immediately.","Black develops and adds pressure to d4.","White prepares to fianchetto the bishop.","Black mirrors the kingside fianchetto plan.","The bishop takes a long diagonal."]},
      {name:"Open Sicilian",level:"Intermediate",line:["e2e4","c7c5","g1f3","d7d6","d2d4","c5d4","f3d4"],notes:["White takes central space.","Black attacks the d4 square.","White develops and prepares d4.","Black supports the centre.","White opens the centre.","Black captures the pawn.","White recaptures with a developed piece."]},
      {name:"Najdorf Variation",level:"Advanced",line:["e2e4","c7c5","g1f3","d7d6","d2d4","c5d4","f3d4","g8f6","b1c3","a7a6"],notes:["A flexible Sicilian structure.","Black contests the centre.","Develop with tempo in mind.","Black supports e5 and controls key squares.","White opens the centre.","Black exchanges pawns.","White recaptures.","Black develops and attacks e4.","White protects the centre.","The Najdorf move prepares ...b5."]},
      {name:"Dragon Variation",level:"Advanced",line:["e2e4","c7c5","g1f3","d7d6","d2d4","c5d4","f3d4","g8f6","b1c3","g7g6"],notes:["The Sicilian begins.","Black challenges the centre.","White develops.","Black supports the centre.","White opens lines.","Black captures.","White recaptures.","Black develops.","White develops.","Black prepares a kingside fianchetto."]}
    ]},
    {name:"Ruy Lopez",items:[
      {name:"Closed Ruy Lopez",level:"Intermediate",line:["e2e4","e7e5","g1f3","b8c6","f1b5","a7a6","b5a4","g8f6"],notes:["White takes the centre.","Black mirrors.","White attacks e5.","Black defends the pawn.","The bishop pins the knight indirectly.","Black asks the bishop a question.","White keeps the bishop active.","Black develops and attacks e4."]},
      {name:"Berlin Defence",level:"Advanced",line:["e2e4","e7e5","g1f3","b8c6","f1b5","g8f6"],notes:["Central control.","Black responds symmetrically.","White develops with tempo.","Black defends e5.","The Ruy Lopez bishop move.","The Berlin Defence."]}
    ]},
    {name:"Queen's Gambit",items:[
      {name:"Queen's Gambit Declined",level:"Beginner",line:["d2d4","d7d5","c2c4","e7e6","b1c3","g8f6"],notes:["White occupies the centre.","Black mirrors.","White offers a flank pawn to challenge d5.","Black supports the centre.","White develops.","Black develops and protects d5."]},
      {name:"Slav Defence",level:"Intermediate",line:["d2d4","d7d5","c2c4","c7c6","g1f3","g8f6"],notes:["White takes central space.","Black occupies the centre.","White challenges d5.","Black supports d5 while keeping the c8 bishop free.","White develops.","Black develops."]}
    ]},
    {name:"Italian Game",items:[
      {name:"Giuoco Piano",level:"Beginner",line:["e2e4","e7e5","g1f3","b8c6","f1c4","f8c5"],notes:["White takes the centre.","Black mirrors.","White develops.","Black develops.","The bishop targets f7.","Black develops actively." ]},
      {name:"Two Knights Defence",level:"Intermediate",line:["e2e4","e7e5","g1f3","b8c6","f1c4","g8f6"],notes:["White takes the centre.","Black mirrors.","White develops.","Black develops.","White aims at f7.","Black challenges e4 and develops."]}
    ]}
  ];
  const puzzles = [
    {title:"Checkmate in one",level:"Beginner",fen:"6k1/5ppp/8/8/8/8/5PPP/5RK1 w - - 0 1",moves:["f1e1"],description:"Find the move that checkmates Black."},
    {title:"Win the queen",level:"Intermediate",fen:"r3k2r/ppp2ppp/2n1bn2/3qp3/3P4/2P1PN2/PP3PPP/RNBQKB1R w KQkq - 0 1",moves:["d4e5"],description:"Find a strong central capture."},
    {title:"Develop with tempo",level:"Beginner",fen:"r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",moves:["f3e5"],description:"Can you win the e5 pawn?"}
  ];
  function msg(text){const el=$("globalMessage");el.textContent=text;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3000);}
  function setConnection(text,ok=false){$("connectionLabel").textContent=text;$("connectionLabel").style.color=ok?"#65d99b":"#aaa";}
  function initSupabase(){if(!window.supabase||!SUPABASE_URL||!SUPABASE_KEY){setConnection("Offline mode");return;}supabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);supabase.auth.getSession().then(async({data})=>{if(data.session){user=data.session.user;await syncProfile();}else{const{data:d,error}=await supabase.auth.signInAnonymously();if(error){console.warn(error);setConnection("Offline mode");return;}user=d.user;await syncProfile();}setConnection("Connected",true);subscribeInvites();}).catch(e=>{console.warn(e);setConnection("Offline mode");});}
  async function syncProfile(){if(!supabase||!user||!username)return;const{error}=await supabase.from("cz_profiles").upsert({id:user.id,username,username_lower:username.toLowerCase(),updated_at:new Date().toISOString()},{onConflict:"id"});if(error)console.warn("Profile sync:",error.message);}
  function applyUsername(name){username=name;localStorage.setItem("cz_username",name);$("sideUsername").textContent=name;$("topUsername").textContent=name;$("myBoardName").textContent=name;$("avatar").textContent=name[0].toUpperCase();$("topAvatar").textContent=name[0].toUpperCase();$("profileAvatar").textContent=name[0].toUpperCase();$("profileUsername").textContent=name;$("changeUsername").value=name;}
  function showApp(){ $("welcome").hidden=true;$("app").hidden=false;applyUsername(username);initSupabase();startComputerGame();}
  $("usernameForm").addEventListener("submit",e=>{e.preventDefault();const n=$("usernameInput").value.trim();if(!/^[A-Za-z0-9_]{3,18}$/.test(n)){msg("Use 3–18 letters, numbers or underscores.");return;}applyUsername(n);showApp();});
  if(username){showApp();}else{$("usernameInput").focus();}
  function navigate(page){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id==="page-"+page));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("pageTitle").textContent=({play:"Play chess",puzzles:"Chess puzzles",learn:"Learn chess",profile:"Your profile"})[page];}
  document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
  function boardHTML(el, g, opts={}){if(!el||!g)return;el.innerHTML="";console.log("BOARD REDRAW:", opts.onSquare, "MODE:", mode);const files=flipped?["h","g","f","e","d","c","b","a"]:["a","b","c","d","e","f","g","h"];const ranks=flipped?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];for(let ri=0;ri<8;ri++)for(let fi=0;fi<8;fi++){const sq=files[fi]+ranks[ri],piece=g.get(sq),color=piece?piece.color:null;const div=document.createElement("button");div.type="button";div.className="square "+(((ri+fi)%2===0)?"light":"dark");div.dataset.square=sq;if (piece) {
  const img = document.createElement("img");
  img.className = "chess-piece";
  img.src = "/ChessZone/pieces/chessnut/" + piece.color + piece.type.toUpperCase() + ".svg";
  img.alt = piece.color === "w" ? "White piece" : "Black piece";
  img.draggable = false;
  div.append(img);
  div.classList.add(piece.color === "w" ? "white-piece" : "black-piece");
}if(opts.selected===sq)div.classList.add("selected");if(opts.targets?.includes(sq))div.classList.add(piece?"capture":"legal");if(fi===0){const c=document.createElement("span");c.className="coord";c.textContent=ranks[ri];div.append(c);}div.onclick = function(e) {
  e.preventDefault();
  e.stopPropagation();
  if (typeof opts.onSquare === "function") {
    opts.onSquare(sq);
  }
};el.append(div);}}
  function refreshBoard(){boardHTML($("chessboard"),game,{selected,targets:legalTargets,onSquare:clickMain});renderMoves();const over=game.game_over();const overlay=$("gameResultOverlay");if(over){let title="Draw";let detail=game.in_stalemate()?"Stalemate.":game.in_threefold_repetition()?"Draw by repetition.":game.in_insufficient_material()?"Draw by insufficient material.":game.in_draw()?"The game is a draw.":"The game has ended.";if(game.in_checkmate()){const winner=game.turn()==="w"?"b":"w";if(mode==="online")title=winner===onlineColor?"You won!":$("opponentName").textContent+" won!";else if(mode==="computer")title=winner==="w"?"You won!":"ChessZone Bot won!";else title=(winner==="w"?"White":"Black")+" won!";detail="Checkmate.";}else if(game.in_stalemate())title="Draw!";$("gameResultTitle").textContent=title;$("gameResultText").textContent=detail;overlay.hidden=false;}else if(overlay){overlay.hidden=true;}$("gameStatus").textContent=game.in_checkmate()?"Checkmate!":game.in_stalemate()?"Draw by stalemate":game.in_check()?(game.turn()==="w"?"White":"Black")+" is in check":(game.turn()==="w"?"White":"Black")+" to move";$("myTurn").textContent=game.turn()==="w"?"WHITE":"BLACK";$("opponentTurn").textContent=game.turn()==="b"?"BLACK":"WHITE";}
  function renderMoves(){const hist=game.history();$("moveCount").textContent=hist.length;$("moveHistory").innerHTML="";if(!hist.length){$("moveHistory").innerHTML='<p class="muted small-text">Your moves will appear here.</p>';return;}for(let i=0;i<hist.length;i+=2){const row=document.createElement("div");row.className="move-row";row.innerHTML=`<span class="move-num">${i/2+1}.</span><span>${hist[i]||""}</span><span>${hist[i+1]||""}</span>`;$("moveHistory").append(row);}}
  console.log("TURN CHECK:", {mode, onlineColor, gameTurn: game.turn()});
  console.log("ONLINE CHECK:", mode, onlineColor, game.turn());
  

function clickMain(sq) {
  if (game.game_over()) return;
  if (mode === "online") {
    if (!roomId) { msg("You are not connected to an online game."); return; }
    if (movePending) { msg("Saving your move. Please wait."); return; }
    if (onlineColor !== game.turn()) { msg("Waiting for your opponent to move."); return; }
  }

  const piece = game.get(sq);

  if (selected && legalTargets.includes(sq)) {
    const move = game.move({
      from: selected,
      to: sq,
      promotion: "q"
    });

    selected = null;
    legalTargets = [];

    if (move) {
      refreshBoard();

      if (mode === "computer" && game.turn() === "b") {
        setTimeout(botMove, 350);
      }

      if (mode === "online") {
        sendOnlineMove();
      }
      return;
    }
  }

  if (piece && piece.color === game.turn()) {
    selected = sq;
    legalTargets = game.moves({
      square: sq,
      verbose: true
    }).map(move => move.to);
  } else {
    selected = null;
    legalTargets = [];
  }

  refreshBoard();
}


 function startComputerGame(){$("gameModeCard").hidden=false;$("undoBtn").hidden=false;mode="computer";game.reset();flipped=false;onlineColor=null;$("opponentName").textContent="ChessZone Bot";$("opponentInfo").textContent="Computer opponent";$("myBoardInfo").textContent="White pieces";$("leaveGame").hidden=true;refreshBoard();}
  function startLocalGame(){$("gameModeCard").hidden=false;$("undoBtn").hidden=false;mode="local";game.reset();flipped=false;onlineColor=null;$("opponentName").textContent="Local player";$("opponentInfo").textContent="Black pieces";$("myBoardInfo").textContent="White pieces";$("leaveGame").hidden=true;refreshBoard();}
  function botMove(){if(mode!=="computer"||game.turn()!=="b"||game.game_over())return;const moves=game.moves({verbose:true});if(!moves.length)return;const level=$("botLevel").value;let chosen=moves[Math.floor(Math.random()*moves.length)];if(level!=="Beginner"){const captures=moves.filter(m=>m.captured);if(captures.length)chosen=captures[Math.floor(Math.random()*captures.length)];}game.move(chosen);refreshBoard();}
  $("newGameBtn").onclick=()=>mode==="local"?startLocalGame():startComputerGame();$("startComputer").onclick=startComputerGame;$("startLocal").onclick=startLocalGame;$("undoBtn").onclick=()=>{game.undo();if(mode==="computer")game.undo();refreshBoard();};$("flipBtn").onclick=()=>{flipped=!flipped;refreshBoard();};
  document.querySelectorAll(".mode-tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".mode-tab").forEach(x=>x.classList.toggle("selected",x===b));mode=b.dataset.mode;["computer","local","online"].forEach(x=>$((x==="computer"?"computerControls":x==="local"?"localControls":"onlineControls")).hidden=x!==mode);if(mode==="computer")startComputerGame();if(mode==="local")startLocalGame();if(mode==="online"){$("opponentName").textContent="Online opponent";$("opponentInfo").textContent="Waiting for invitation or room";}});
  function subscribeInvites(){if(!supabase||!user)return;inviteChannel=supabase.channel("cz-invites-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"cz_invites",filter:"to_id=eq."+user.id},async payload=>{const inv=payload.new;if(inv.status!=="pending")return;const{data:profile}=await supabase.from("cz_profiles").select("username").eq("id",inv.from_id).maybeSingle();pendingInvite=inv;$("incomingName").textContent=profile?.username||"A friend";$("incomingColor").textContent="You will play "+(inv.to_color==="w"?"White":"Black");$("inviteToast").hidden=false;}).on("postgres_changes",{event:"INSERT",schema:"public",table:"cz_games",filter:"white_id=eq."+user.id},payload=>{const g=payload.new;if(g?.id&&!roomId)enterOnlineGame(g.id,g.room_code||"Online game","w");}).on("postgres_changes",{event:"INSERT",schema:"public",table:"cz_games",filter:"black_id=eq."+user.id},payload=>{const g=payload.new;if(g?.id&&!roomId)enterOnlineGame(g.id,g.room_code||"Online game","b");}).subscribe();}
  async function sendInvite(){if(!supabase||!user){msg("Online invitations need a Supabase connection.");return;}const target=$("inviteUsername").value.trim();if(!target){msg("Enter your friend's username.");return;}const{data:friend,error:findErr}=await supabase.from("cz_profiles").select("id,username").eq("username_lower",target.toLowerCase()).maybeSingle();if(findErr||!friend){msg("We couldn't find that username. They need to open ChessZone first.");return;}if(friend.id===user.id){msg("You can't challenge yourself.");return;}const choice=$("inviteColor").value;const color=choice==="random"?(Math.random()<.5?"w":"b"):choice;const{error}=await supabase.from("cz_invites").insert({from_id:user.id,to_id:friend.id,from_color:color,to_color:color==="w"?"b":"w",status:"pending"});if(error){msg("Invite could not be sent: "+error.message);return;}msg("Challenge sent to "+friend.username+"!");}
  $("sendInvite").onclick=sendInvite;
  async function declineInvite(){if(!pendingInvite)return;await supabase.from("cz_invites").update({status:"declined"}).eq("id",pendingInvite.id);$("inviteToast").hidden=true;pendingInvite=null;}
  async function acceptInvite(){if(!pendingInvite)return;const{data,error}=await supabase.rpc("cz_accept_invite",{invite_id:pendingInvite.id});if(error){msg("Could not accept: "+error.message);return;}$("inviteToast").hidden=true;pendingInvite=null;enterOnlineGame(data.game_id,data.room_code,data.player_color);}
  $("declineInvite").onclick=declineInvite;$("dismissInvite").onclick=()=>{$("inviteToast").hidden=true;};$("acceptInvite").onclick=acceptInvite;
  
async function enterOnlineGame(id, code, color) {
  selected = null;
  legalTargets = [];
  roomId = id;
  mode = "online";

  const { data, error } = await supabase
    .from("cz_games")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) {
    msg("Could not load online game: " + (error?.message || "Game not found."));
    return;
  }

  // Determine the player's colour from their actual Supabase ID.
  if (data.white_id === user.id) {
    onlineColor = "w";
  } else if (data.black_id === user.id) {
    onlineColor = "b";
  } else {
    msg("Your account is not a player in this game.");
    return;
  }

  game.reset();
  if (data.fen && !game.load(data.fen)) {
    msg("The saved chess position could not be loaded.");
    return;
  }

  flipped = onlineColor === "b";

  $("opponentName").textContent = "Online opponent";
  $("opponentInfo").textContent = "Online match";
  $("gameModeCard").hidden = true;
  const opponentId = onlineColor === "w" ? data.black_id : data.white_id;
  if (opponentId) {
    const { data: opponentProfile } = await supabase.from("cz_profiles").select("username").eq("id", opponentId).maybeSingle();
    if (opponentProfile?.username) $("opponentName").textContent = opponentProfile.username;
  }
  $("myBoardInfo").textContent =
    onlineColor === "w" ? "White pieces" : "Black pieces";
  $("leaveGame").hidden = false;
  $("gameModeCard").hidden = true;
  $("undoBtn").hidden = true;

  refreshBoard();

  if (gameChannel) {
    supabase.removeChannel(gameChannel);
  }

  gameChannel = supabase
    .channel("cz-game-" + id)
    .on(
      "broadcast",
      { event: "chess_move" },
      ({ payload }) => {
        if (!payload || payload.player_id === user.id || !payload.uci) return;
        const uci = payload.uci;
        const received = game.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] || "q"
        });
        if (!received) {
          console.error("Rejected online move:", uci);
          $("onlineMessage").textContent = "Received an invalid move. Please rejoin the game.";
          return;
        }
        selected = null;
        legalTargets = [];
        refreshBoard();
        $("onlineMessage").textContent = "Opponent played " + received.san + ". Your turn.";
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "cz_games",
        filter: "id=eq." + id
      },
      payload => {
        const row = payload.new;
        if (row.fen && row.fen !== game.fen()) {
          game.load(row.fen);
          selected = null;
          legalTargets = [];
          refreshBoard();
        }
      }
    )
    .subscribe(status => {
      console.log("ChessZone game channel:", status);
      if (status === "SUBSCRIBED") {
        $("onlineMessage").textContent = "Connected to room " + code + ". Waiting for moves.";
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        $("onlineMessage").textContent = "Live move connection failed. Please rejoin the game.";
      }
    });

  $("onlineMessage").textContent = "Connected to room " + code + ".";
  msg("Online game ready. You are " +
      (onlineColor === "w" ? "White" : "Black") + ".");
}

  
async function sendOnlineMove() {
  if (!supabase || !roomId || !user || !gameChannel) {
    msg("Online move connection is missing. Please rejoin the room.");
    game.undo();
    refreshBoard();
    return;
  }

  const history = game.history({ verbose: true });
  const lastMove = history[history.length - 1];
  if (!lastMove) return;
  const uci = lastMove.from + lastMove.to + (lastMove.promotion || "");

  $("onlineMessage").textContent = "Sending " + lastMove.san + " to opponent…";

  try {
    const sent = await gameChannel.send({
      type: "broadcast",
      event: "chess_move",
      payload: {
        player_id: user.id,
        uci,
        san: lastMove.san
      }
    });

    if (sent !== "ok") {
      throw new Error("Live move message was not accepted (" + sent + ").");
    }

    $("onlineMessage").textContent = "You played " + lastMove.san + ". Waiting for opponent.";

    // Save the current position as a backup for reconnects. Live play uses the
    // move message above, so the opponent does not have to wait for this RPC.
    const { error } = await supabase.rpc("cz_save_move", {
      game_id: roomId,
      new_fen: game.fen(),
      new_pgn: game.pgn(),
      next_turn: game.turn()
    });
    if (error) console.warn("Move was broadcast but backup save failed:", error.message);
  } catch (error) {
    console.error("ChessZone could not send online move:", error);
    msg("Move could not be sent: " + (error.message || "Unknown error"));
    $("onlineMessage").textContent = "Move could not be sent. Please rejoin the room.";
    game.undo();
    refreshBoard();
  }
}

  $("leaveGame").onclick=async()=>{if(gameChannel)supabase.removeChannel(gameChannel);gameChannel=null;roomId=null;onlineColor=null;$("gameModeCard").hidden=false;startComputerGame();msg("You left the online game.");};
  function renderOpeningTree(){const host=$("openingTree");host.innerHTML="";openings.forEach((group,gi)=>{const wrap=document.createElement("div");wrap.className="opening-group";const title=document.createElement("button");title.className="opening-main";title.innerHTML=`<span>${group.name}</span><span>＋</span>`;const list=document.createElement("div");list.className="variation-list";group.items.forEach((item,ii)=>{const b=document.createElement("button");b.className="variation";b.textContent=item.name+" · "+item.level;b.onclick=()=>loadLesson(gi,ii);list.append(b);});title.onclick=()=>list.hidden=!list.hidden;wrap.append(title,list);host.append(wrap);});}
  function loadLesson(gi,ii){currentLesson=gi;lessonIndex=0;const item=openings[gi].items[ii];$("lessonTitle").textContent=item.name;$("lessonSubtitle").textContent=openings[gi].name+" · "+item.level;$("lessonExplanation").textContent="Start the line, then use Next move to follow the variation.";lessonGame=new Chess();renderLesson();document.querySelectorAll(".variation").forEach(x=>x.classList.toggle("active",x.textContent.startsWith(item.name)));}
  function currentLessonItem(){return openings[currentLesson].items.find(x=>x.name===$("lessonTitle").textContent)||openings[0].items[0];}
  function renderLesson(){boardHTML($("lessonBoard"),lessonGame||new Chess());}
  $("lessonNext").onclick=()=>{const item=currentLessonItem();if(lessonIndex>=item.line.length){$("lessonExplanation").textContent="Variation complete. Restart to study it again.";return;}const uci=item.line[lessonIndex];const move=lessonGame.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});if(!move){$("lessonExplanation").textContent="This lesson line needs review.";return;}$("lessonExplanation").textContent=item.notes[lessonIndex]||"Develop your pieces and improve your position.";lessonIndex++;renderLesson();};$("lessonBack").onclick=()=>{if(lessonIndex>0){lessonGame=new Chess();const item=currentLessonItem();for(let i=0;i<lessonIndex-1;i++)lessonGame.move({from:item.line[i].slice(0,2),to:item.line[i].slice(2,4),promotion:"q"});lessonIndex--;renderLesson();$("lessonExplanation").textContent="Moved back one step.";}};$("lessonRestart").onclick=()=>{lessonGame=new Chess();lessonIndex=0;renderLesson();$("lessonExplanation").textContent="Lesson restarted.";};
  renderOpeningTree();loadLesson(0,0);
  function loadPuzzle(){const level=$("puzzleDifficulty").value;const candidates=puzzles.filter(p=>p.level===level);puzzleIndex=(puzzleIndex+1)%puzzles.length;let p=candidates.length?candidates[puzzleIndex%candidates.length]:puzzles[0];$("puzzleTitle").textContent=p.title;$("puzzleLevelTag").textContent=p.level.toUpperCase();$("puzzleDescription").textContent=p.description;$("puzzleFeedback").textContent="Find the best move.";puzzleGame=new Chess(p.fen);puzzleSelected=null;renderPuzzle();}
  function renderPuzzle(){boardHTML($("puzzleBoard"),puzzleGame||new Chess(),{selected:puzzleSelected,onSquare:puzzleClick});}
  function puzzleClick(sq){if(!puzzleGame)return;const p=puzzleGame.get(sq);if(puzzleSelected){const m=puzzleGame.move({from:puzzleSelected,to:sq,promotion:"q"});if(m){const expected=puzzles.find(x=>x.title===$("puzzleTitle").textContent)?.moves||[];if(expected.includes(m.from+m.to)){$("puzzleFeedback").textContent="Correct move! Great calculation.";puzzleScore++;localStorage.setItem("cz_puzzles",puzzleScore);xp+=10;localStorage.setItem("cz_xp",xp);$("puzzleScore").textContent=puzzleScore;$("statXP").textContent=xp;}else{$("puzzleFeedback").textContent="Not quite. Reset and try another idea.";puzzleGame.undo();}puzzleSelected=null;renderPuzzle();return;}}puzzleSelected=p?((p.color===puzzleGame.turn())?sq:null):null;renderPuzzle();}
  $("puzzleReset").onclick=loadPuzzle;$("puzzleNext").onclick=loadPuzzle;$("puzzleHint").onclick=()=>{$("puzzleFeedback").textContent="Hint: look for checks, captures and immediate threats.";};$("puzzleDifficulty").onchange=loadPuzzle;loadPuzzle();$("puzzleScore").textContent=puzzleScore;
  $("saveUsername").onclick=async()=>{const n=$("changeUsername").value.trim();if(!/^[A-Za-z0-9_]{3,18}$/.test(n)){msg("Use 3–18 letters, numbers or underscores.");return;}applyUsername(n);await syncProfile();$("profileMessage").textContent="Username saved on this device and synced when online.";};
  function updateStats(){$("statWins").textContent=wins;$("statPuzzles").textContent=puzzleScore;$("statXP").textContent=xp;}updateStats();
})();

/* ChessZone Game Review — local engine-backed review UI */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const PIECES={w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"},b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"}};
  const TYPES=["Brilliant","Great","Best","Excellent","Good","Book","Inaccuracy","Mistake","Miss","Blunder"];
  const ICONS={"Brilliant":"‼","Great":"!","Best":"★","Excellent":"👍","Good":"✓","Book":"▤","Inaccuracy":"?!","Mistake":"?","Miss":"✖","Blunder":"??"};
  const COLORS={"Brilliant":"#16bfa5","Great":"#5799d0","Best":"#83b84b","Excellent":"#83b84b","Good":"#9ac17b","Book":"#c89a72","Inaccuracy":"#f2c51c","Mistake":"#ff984e","Miss":"#ff625e","Blunder":"#ff443b"};
  let review=null, current=0, retryMode=false, retryGame=null, retryFrom=null, bestShown=false;
  function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function fenBoard(fen){return fen.split(" ")[0].split("/").map(row=>{const a=[];for(const c of row){if(/[1-8]/.test(c))for(let n=+c;n>0;n--)a.push(".");else a.push(c);}return a;});}
  function material(g){const values={p:100,n:320,b:330,r:500,q:900,k:0};let score=0;g.board().flat().forEach(p=>{if(p)score+=(p.color==="w"?1:-1)*values[p.type];});return score;}
  function positional(g){let score=0;g.board().forEach((row,r)=>row.forEach((p,c)=>{if(!p)return;const advance=p.color==="w"?6-r:r-1,center=3.5-Math.abs(3.5-c);let v=0;if(p.type==="p")v=advance*7+center*3;else if(p.type==="n"||p.type==="b")v=center*9;else if(p.type==="r")v=advance*1.5;score+=(p.color==="w"?1:-1)*v;}));return score;}
  function evaluate(g){if(g.in_checkmate())return g.turn()==="w"?-30000:30000;return material(g)+positional(g);}
  function mobilityEval(g){const base=evaluate(g),side=g.turn(),moves=g.moves({verbose:true});if(!moves.length)return base;let best=side==="w"?-Infinity:Infinity;for(const m of moves){g.move({from:m.from,to:m.to,promotion:m.promotion||"q"});const s=evaluate(g);g.undo();if(side==="w")best=Math.max(best,s);else best=Math.min(best,s);}return best;}
  function expectedPoints(cp,rating){const scale=360+Math.max(0,Math.min(2600,Number(rating)||1200))*0.12;const win=1/(1+Math.exp(-cp/scale));const draw=.28*Math.exp(-Math.pow(cp/430,2));return Math.max(0,Math.min(1,win*(1-draw)+.5*draw));}
  function classify(loss,ply,move,best,pre,post){
    if(ply<=10)return "Book";
    if(loss<.012){if(move.captured&&best&&best.captured===undefined&&Math.abs(pre-post)>70)return "Brilliant";return "Best";}
    if(loss<.035)return "Excellent";
    if(loss<.065)return "Good";
    if(loss<.13)return "Inaccuracy";
    if(loss<.25)return "Mistake";
    return "Blunder";
  }
  function analyze(pgn,ratingW,ratingB){
    const game=new Chess();if(!game.load_pgn(pgn))throw Error("Could not read the recorded PGN.");
    const history=game.history({verbose:true});if(!history.length)throw Error("This game has no moves to review.");
    const replay=new Chess(),items=[],epGraph=[.5],counts={w:{},b:{}},acc={w:[],b:[]};
    TYPES.forEach(t=>{counts.w[t]=0;counts.b[t]=0;});
    for(let i=0;i<history.length;i++){
      const move=history[i],side=replay.turn(),beforeFen=replay.fen(),beforeCp=evaluate(replay),beforeEp=expectedPoints(beforeCp,side==="w"?ratingW:ratingB);
      const candidates=replay.moves({verbose:true}),candidateScores=[];
      for(const cand of candidates){replay.move({from:cand.from,to:cand.to,promotion:cand.promotion||"q"});const score=mobilityEval(replay);replay.undo();candidateScores.push({move:cand,score:side==="w"?score:-score});}
      const best=candidateScores.reduce((a,b)=>!a||b.score>a.score?b:a,null);
      const played=candidates.find(m=>m.from===move.from&&m.to===move.to&&(m.promotion||"")===(move.promotion||""));
      replay.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
      const afterFen=replay.fen(),afterCp=mobilityEval(replay)*(side==="w"?1:-1),afterEp=expectedPoints(afterCp,side==="w"?ratingW:ratingB);
      const bestCp=best?best.score:afterCp,bestEp=expectedPoints(bestCp,side==="w"?ratingW:ratingB),loss=Math.max(0,bestEp-afterEp);
      let category=classify(loss,i+1,played,best?.move,beforeCp,afterCp);
      if(loss<.025&&best&&played&&(played.san.includes("+")||played.captured)&&best.move.san!==played.san&&category==="Excellent")category="Great";
      if(replay.in_checkmate())category="Best";
      if(best&&best.score-afterCp>450&&replay.moves().length>0)category="Miss";
      if(played&&played.captured&&loss<.025&&best&&best.move.from!==played.from&&best.move.to!==played.to)category="Brilliant";
      counts[side][category]++;acc[side].push(Math.max(0,1-loss*2.8));
      items.push({ply:i+1,side,san:move.san,uci:move.from+move.to+(move.promotion||""),beforeFen,afterFen,beforeCp,afterCp,beforeEp,afterEp,bestEp,loss,category,best:best?best.move.san:"—",bestUci:best?best.move.from+best.move.to+(best.move.promotion||""):"",bestFen:afterFen,comment:explain(category,move.san,best?.move.san,loss)});
      epGraph.push((evaluate(replay)+0)/(1000+Math.abs(evaluate(replay)))); 
    }
    const result=game.header().Result||"*";
    return {items,counts,accuracy:{w:Math.round(100*(acc.w.reduce((a,b)=>a+b,0)/(acc.w.length||1))),b:Math.round(100*(acc.b.reduce((a,b)=>a+b,0)/(acc.b.length||1)))},players:{w:"White",b:"Black"},ratings:{w:ratingW,b:ratingB},result,graph:items.map(x=>x.afterCp)};
  }
  function explain(cat,played,best,loss){if(cat==="Book")return "Opening theory move.";if(cat==="Brilliant")return "A strong move with a sacrifice or tactical idea. Verify the continuation.";if(cat==="Best")return "This matches the engine's top choice.";if(cat==="Great")return "A strong, purposeful move.";if(cat==="Excellent")return "Very close to the engine's preferred move.";if(cat==="Good")return "A sound move that keeps the position playable.";if(cat==="Inaccuracy")return "This slightly reduces your expected points. "+(best?"Consider "+best+".":"");if(cat==="Mistake")return "This gives up a meaningful part of your advantage. "+(best?"The engine preferred "+best+".":"");if(cat==="Miss")return "A tactical opportunity was overlooked. "+(best?"Try "+best+".":"");return "This substantially worsens the position. "+(best?"The best move was "+best+".":"");}
  function boardMarkup(fen,uci=""){const rows=fenBoard(fen),from=uci.slice(0,2),to=uci.slice(2,4),files="abcdefgh",pieceSet=(localStorage.getItem("cz_piece_set")||"chessnut"),theme=(localStorage.getItem("cz_board_theme")||"crimson"),chessComPieces=document.body.dataset.siteMode==="chesscom"&&pieceSet==="chessnut";return '<div class="gr-board chessboard" data-theme="'+esc(theme)+'" data-piece-set="'+esc(pieceSet)+'" role="img" aria-label="Reviewed chess position">'+rows.map((row,r)=>row.map((p,c)=>{const sq=files[c]+(8-r),isLast=sq===from||sq===to,light=(r+c)%2===0,piece=p==="."?null:{color:p===p.toLowerCase()?"b":"w",type:p.toLowerCase()},src=piece?(chessComPieces?"https://images.chesscomfiles.com/chess-themes/pieces/neo/150/"+piece.color+piece.type+".png":pieceSet==="chessnut"?"pieces/chessnut/"+piece.color+piece.type.toUpperCase()+".svg":"pieces/"+pieceSet+"/"+piece.type+".svg"):"";return '<div class="square '+(light?"light":"dark")+(isLast?" last-move":"")+(piece?(piece.color==="w"?" white-piece":" black-piece"):"")+'" data-square="'+sq+'">'+(piece?'<img class="chess-piece" src="'+src+'" alt="'+(piece.color==="w"?"White ":"Black ")+piece.type+'" draggable="false" onerror="this.onerror=null;this.outerHTML=\'<span class=&quot;chess-piece-glyph&quot;>♟</span>\'">':"")+(c===0?'<span class="coord">'+(8-r)+'</span>':"")+(r===7?'<span class="coord-file">'+files[c]+'</span>':"")+'</div>';}).join("")).join("")+'</div>';}
  function graphMarkup(){const vals=review.graph,all=vals.map(v=>Math.max(-900,Math.min(900,v))),w=600,h=140,pts=all.map((v,i)=>(i/(Math.max(1,all.length-1))*w)+","+(h/2-v/1800*h)).join(" ");return '<svg class="gr-graph" viewBox="0 0 600 140" role="img" aria-label="Evaluation graph"><line x1="0" y1="70" x2="600" y2="70" stroke="currentColor" opacity=".3"/><polyline points="'+pts+'" fill="none" stroke="#83b84b" stroke-width="3" stroke-linejoin="round"/></svg>';}
  function render(){
    const item=review.items[current],modal=$("gameReviewModal");if(!modal)return;
    const counts=review.counts,catRows=TYPES.map(t=>'<div class="gr-stat-row"><span>'+esc(t)+'</span><b style="color:'+COLORS[t]+'">'+counts.w[t]+'</b><i style="background:'+COLORS[t]+'">'+ICONS[t]+'</i><b style="color:'+COLORS[t]+'">'+counts.b[t]+'</b></div>').join("");
    const list=review.items.map((m,i)=>'<button class="gr-move '+(i===current?"active":"")+'" data-ply="'+i+'"><span>'+(Math.ceil(m.ply/2))+(m.side==="w"?".":"…")+'</span><span>'+esc(m.san)+'</span><small style="color:'+COLORS[m.category]+'">'+ICONS[m.category]+' '+esc(m.category)+'</small></button>').join("");
    modal.innerHTML='<div class="gr-modal-card"><header class="gr-header"><div><small>GAME REVIEW</small><h2>Review your game</h2></div><button id="grClose" aria-label="Close review">×</button></header><div class="gr-summary"><div class="gr-player"><strong>'+esc(review.players.w)+'</strong><b>'+review.accuracy.w+'</b><small>Accuracy</small></div><div class="gr-player"><strong>'+esc(review.players.b)+'</strong><b>'+review.accuracy.b+'</b><small>Accuracy</small></div></div><section class="gr-stats">'+catRows+'</section><section class="gr-analysis"><div class="gr-board-wrap">'+boardMarkup(retryMode&&retryGame?retryGame.fen():item.afterFen,item.uci)+'<div class="gr-controls"><button id="grPrev" '+(current===0?"disabled":"")+'>← Back</button><span>'+current+' / '+review.items.length+'</span><button id="grNext" '+(current===review.items.length-1?"disabled":"")+'>Next →</button></div><p class="gr-eval">Expected points: '+item.beforeEp.toFixed(2)+' → '+item.afterEp.toFixed(2)+' <small> · move loss '+(item.loss*100).toFixed(1)+' pp</small></p></div><aside class="gr-coach"><h3>'+esc(item.category)+' <span style="color:'+COLORS[item.category]+'">'+ICONS[item.category]+'</span></h3><p>'+esc(item.comment)+'</p><div class="gr-best"><small>ENGINE BEST</small><strong>'+esc(item.best)+'</strong><button id="grShowBest">Show line</button></div><div class="gr-retry"><button id="grRetry">Retry this move</button><p id="grRetryFeedback"></p></div></aside></section><section class="gr-graph-wrap"><h3>Game graph</h3>'+graphMarkup()+'</section><section class="gr-moves-wrap"><h3>Move-by-move</h3><div class="gr-move-list">'+list+'</div></section></div>';
    $("grClose").onclick=()=>modal.hidden=true;$("grPrev").onclick=()=>{current=Math.max(0,current-1);render();};$("grNext").onclick=()=>{current=Math.min(review.items.length-1,current+1);render();};
    modal.querySelectorAll("[data-ply]").forEach(b=>b.onclick=()=>{current=Number(b.dataset.ply);render();});
    $("grShowBest").onclick=()=>{const old=modal.querySelector(".gr-line-preview");if(old){old.remove();$("grShowBest").textContent="Show line";return;}const g=new Chess(item.beforeFen);if(item.bestUci)g.move({from:item.bestUci.slice(0,2),to:item.bestUci.slice(2,4),promotion:item.bestUci[4]||"q"});const box=document.createElement("div");box.className="gr-line-preview";box.innerHTML='<p class="gr-line">Best move: '+esc(item.best)+' · resulting position</p>'+boardMarkup(g.fen(),item.bestUci);modal.querySelector(".gr-best").append(box);$("grShowBest").textContent="Hide line";};
    $("grRetry").onclick=()=>{retryMode=!retryMode;retryGame=retryMode?new Chess(item.beforeFen):null;retryFrom=null;$("grRetryFeedback").textContent=retryMode?"Click a piece, then its destination.":"Retry cancelled.";const board=modal.querySelector(".gr-board-wrap .gr-board");if(board)board.outerHTML=boardMarkup(retryMode?retryGame.fen():item.afterFen,item.uci);if(retryMode)attachRetrySquares();};
    function attachRetrySquares(){const board=modal.querySelector(".gr-board-wrap .gr-board");if(!board)return;board.querySelectorAll("[data-square]").forEach(cell=>cell.addEventListener("click",()=>{const sq=cell.dataset.square,p=retryGame.get(sq);if(!retryFrom){if(!p||p.color!==retryGame.turn()){$("grRetryFeedback").textContent="Select a piece for the side to move.";return;}retryFrom=sq;$("grRetryFeedback").textContent="Selected "+sq+" — choose destination.";return;}const from=retryFrom;retryFrom=null;let move=null;try{move=retryGame.move({from,to:sq,promotion:"q"});}catch(e){}if(!move){$("grRetryFeedback").textContent="Illegal move. Select a piece and retry.";return;}const uci=move.from+move.to+(move.promotion||"");$("grRetryFeedback").textContent=uci===item.bestUci?"Correct! You found the engine's best move.":"Legal move, but engine preferred "+item.best+". Try again.";board.outerHTML=boardMarkup(retryGame.fen(),uci);retryGame=new Chess(item.beforeFen);attachRetrySquares();}));}
  }
  function openReviewData(data){if(!data||!data.pgn){alert("This game has no saved move record to review.");return;}try{review=analyze(data.pgn,data.ratingW||1200,data.ratingB||1200);review.players={w:data.white||"White",b:data.black||"Black"};current=0;$("gameReviewModal").hidden=false;render();}catch(e){alert("Game Review could not analyze this game: "+e.message);}}
  window.czOpenFinishedReview=function(){openReviewData(window.czFinishedGameReview);};
  window.czOpenSavedReview=function(data){openReviewData(data);};
  document.addEventListener("keydown",e=>{if($("gameReviewModal")&&!$("gameReviewModal").hidden){if(e.key==="Escape")$("gameReviewModal").hidden=true;if(e.key==="ArrowLeft"){current=Math.max(0,current-1);render();}if(e.key==="ArrowRight"){current=Math.min(review.items.length-1,current+1);render();}}});
})();
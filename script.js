/* ChessZone redesign. Set your Supabase URL and publishable key below. */
(() => {
  "use strict";
  const SUPABASE_URL = "https://lltjxmtmnhggbcjgjomt.supabase.co";
  const SUPABASE_KEY = "sb_publishable_ANnW5ZEzuPm0TQQS0fR_zQ_Nwp1wa8f";
  const $ = id => document.getElementById(id);
  let supabase = null, user = null, username = localStorage.getItem("cz_username") || "", movePending = false, invitePollTimer = null;
  // Must exist before auth/profile callbacks can request badge data.
  const badgeRequestsInFlight=new Map();
  let currentCountryCode="",currentFlairCode="none";
  const flairIcons={pawn:"♟",knight:"♞",queen:"♛",crown:"👑",star:"⭐",fire:"🔥",lightning:"⚡",trophy:"🏆",globe:"🌍",rocket:"🚀",heart:"❤️",coffee:"☕",dragon:"🐉"};
  const flairLabels={pawn:"Pawn",knight:"Knight",queen:"Queen",crown:"Crown",star:"Star",fire:"Fire",lightning:"Lightning",trophy:"Trophy",globe:"Globe",rocket:"Rocket",heart:"Heart",coffee:"Coffee",dragon:"Dragon"};
  const countryCodes="AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GD GE GF GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ");
  const countryNames=new Intl.DisplayNames([navigator.language||"en"],{type:"region"});
  function countryFlagEmoji(code){const value=String(code||"").toUpperCase();if(!/^[A-Z]{2}$/.test(value))return "";return String.fromCodePoint(...[...value].map(ch=>127397+ch.charCodeAt(0)));}
  function decoratePlayerName(element,countryCode=currentCountryCode,flairCode=currentFlairCode){
    if(!element)return;
    element.querySelectorAll(".cz-player-identity-mark").forEach(node=>node.remove());
    const flair=flairIcons[flairCode];
    if(flair){const mark=document.createElement("span");mark.className="cz-player-identity-mark cz-player-flair";mark.textContent=flair;mark.title=flairLabels[flairCode]||"Flair";mark.setAttribute("aria-label",mark.title);element.append(mark);}
    const flag=countryFlagEmoji(countryCode);
    if(flag){const mark=document.createElement("span");mark.className="cz-player-identity-mark cz-player-country";mark.textContent=flag;const label=countryNames.of(String(countryCode).toUpperCase())||countryCode;mark.title=label;mark.setAttribute("aria-label",label);element.append(mark);}
  }
  function populateProfileIdentityControls(){
    const country=$("profileCountryInput"),flair=$("profileFlairInput"),search=$("profileCountrySearch");
    if(country){countryCodes.map(code=>({code,name:countryNames.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name)).forEach(item=>{const option=document.createElement("option");option.value=item.code;option.textContent=countryFlagEmoji(item.code)+" "+item.name;option.dataset.search=(item.name+" "+item.code).toLocaleLowerCase();country.append(option);});}
    if(search&&country)search.addEventListener("input",()=>{
      const query=search.value.trim().toLocaleLowerCase();
      Array.from(country.options).forEach(option=>{
        if(!option.value){option.hidden=false;return;}
        const label=option.dataset.search||option.textContent.toLocaleLowerCase();
        option.hidden=!!query&&!label.includes(query);
      });
    });
    if(flair)Object.entries(flairLabels).forEach(([code,label])=>{const option=document.createElement("option");option.value=code;option.textContent=flairIcons[code]+" "+label;flair.append(option);});
    const nameInput=$("changeUsername");
    const update=()=>{const preview=$("profileIdentityPreview");if(!preview)return;preview.innerHTML="";const sample=document.createElement("strong");sample.textContent=nameInput?.value.trim()||username||"Your username";decoratePlayerName(sample,country?.value||"",flair?.value||"none");preview.append(sample);};
    country?.addEventListener("change",update);flair?.addEventListener("change",update);nameInput?.addEventListener("input",update);update();
  }
  function applyCurrentPlayerIdentity(){["sideUsername","topUsername","myBoardName","profileUsername"].forEach(id=>decoratePlayerName($(id)));}
  const badgeIcons={first_victory:"♟",wins_10:"♜",wins_50:"♞",wins_100:"♛",winning_streak_5:"🔥",unstoppable_10:"⚡",draw_master_10:"½",online_player:"🌐",veteran_100:"🏆",checkmate_artist_25:"♚"};
  // Keep each ChessZone tab's Supabase login in tab-scoped storage. This lets
  // two accounts stay signed in in separate tabs of the same browser.
  const AUTH_STORAGE_KEY = "sb-lltjxmtmnhggbcjgjomt-auth-token";
  function createChessZoneClient(){
    // One-time migration of an existing browser-wide session into this tab.
    // Keep the legacy value until explicit logout so another new tab can also
    // start from the current account and then sign into a different account.
    if(!sessionStorage.getItem(AUTH_STORAGE_KEY)){
      const legacySession=localStorage.getItem(AUTH_STORAGE_KEY);
      if(legacySession)sessionStorage.setItem(AUTH_STORAGE_KEY,legacySession);
    }
    return window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
      auth:{storage:window.sessionStorage,storageKey:AUTH_STORAGE_KEY,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
  }
  let czGamePrefs={showLegalMoves:true,highlightLastMove:true,highlightCheck:true,confirmResign:true,confirmNewGame:true,autoQueen:true,showCoordinates:true};
  let czPrivacyPrefs={profile_public:true,allow_friend_requests:true,allow_game_invites:true,show_online_status:true,save_games:true};
  try{czGamePrefs={...czGamePrefs,...JSON.parse(localStorage.getItem("cz_game_preferences")||"{}")};}catch(_){}
  function paintSwitch(id,on){const el=$(id);if(el){el.setAttribute("aria-checked",String(!!on));el.classList.toggle("is-on",!!on);}}
  function applyGamePrefs(){const ids={showLegalMoves:"prefLegalMoves",highlightLastMove:"prefLastMove",highlightCheck:"prefCheck",confirmResign:"prefConfirmResign",confirmNewGame:"prefConfirmNewGame",autoQueen:"prefAutoQueen",showCoordinates:"prefCoordinates"};Object.entries(ids).forEach(([key,id])=>paintSwitch(id,czGamePrefs[key]));}
  function saveGamePref(key,value){czGamePrefs[key]=!!value;localStorage.setItem("cz_game_preferences",JSON.stringify(czGamePrefs));applyGamePrefs();if(typeof refreshBoard==="function"&&game)refreshBoard();}
  const privacyIds={profile_public:"privacyProfilePublic",allow_friend_requests:"privacyFriendRequests",allow_game_invites:"privacyGameInvites",save_games:"privacySaveGames"};
  function applyPrivacyPrefs(){Object.entries(privacyIds).forEach(([key,id])=>paintSwitch(id,czPrivacyPrefs[key]));if(document.body)document.body.dataset.showOnlineStatus=String(czPrivacyPrefs.show_online_status!==false);}
  async function savePrivacyPref(key,value){const status=$("privacySettingsStatus");if(!supabase||!user){status.textContent="Sign in to save privacy settings to your account.";return;}const previous=czPrivacyPrefs[key];czPrivacyPrefs[key]=!!value;paintSwitch(privacyIds[key],value);status.textContent="Saving…";const{error}=await supabase.from("cz_profiles").update({[key]:!!value}).eq("id",user.id);if(error){czPrivacyPrefs[key]=previous;paintSwitch(privacyIds[key],previous);status.textContent="Could not save this setting: "+error.message;return;}status.textContent="Privacy setting saved to your account.";}
  Object.entries({showLegalMoves:"prefLegalMoves",highlightLastMove:"prefLastMove",highlightCheck:"prefCheck",confirmResign:"prefConfirmResign",confirmNewGame:"prefConfirmNewGame",autoQueen:"prefAutoQueen",showCoordinates:"prefCoordinates"}).forEach(([key,id])=>$(id)?.addEventListener("click",()=>saveGamePref(key,$(id).getAttribute("aria-checked")!=="true")));
  Object.entries(privacyIds).forEach(([key,id])=>$(id)?.addEventListener("click",()=>savePrivacyPref(key,$(id).getAttribute("aria-checked")!=="true")));
  applyGamePrefs();applyPrivacyPrefs();
  $("settingsChangePassword")?.addEventListener("click",async()=>{const a=$("settingsNewPassword").value,b=$("settingsConfirmPassword").value,note=$("settingsPasswordStatus"),button=$("settingsChangePassword");if(!supabase||!user){note.textContent="Sign in before changing your password.";return;}if(a.length<12||!/[a-z]/.test(a)||!/[A-Z]/.test(a)||!/[0-9]/.test(a)||! /[^\w]/.test(a)){note.textContent="Use 12+ characters with uppercase, lowercase, a number and a symbol.";return;}if(a!==b){note.textContent="The passwords do not match.";return;}button.disabled=true;note.textContent="Updating securely…";const{error}=await supabase.auth.updateUser({password:a});button.disabled=false;if(error){note.textContent="Password update failed: "+error.message;return;}$("settingsNewPassword").value="";$("settingsConfirmPassword").value="";note.textContent="Password updated successfully.";});

  let customPositionEnabled=false, customPositionReady=false;
  const customStartBoard=()=>{const b=Array(64).fill(".");b[4]="k";b[60]="K";return b;};
  let customPositionBoard=customStartBoard();
  const customPieceGlyph={K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"};
  function customPositionFen(){
    const ranks=[];
    for(let r=0;r<8;r++){let row="",empty=0;for(let c=0;c<8;c++){const p=customPositionBoard[r*8+c];if(p===".")empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;ranks.push(row);}
    return ranks.join("/")+" "+$("customTurn").value+" - - 0 1";
  }
  function placeCustomPositionSquare(square){
    const file=square.charCodeAt(0)-97,rank=8-Number(square[1]),index=rank*8+file,chosen=$("customPiece").value;
    if(chosen==="K"||chosen==="k")customPositionBoard=customPositionBoard.map(p=>p===chosen?".":p);
    customPositionBoard[index]=chosen==="erase"?".":chosen;
    updateCustomPositionStatus();refreshBoard();
  }
  function updateCustomPositionStatus(){
    const status=$("customPositionStatus");if(!status)return;
    const whites=customPositionBoard.filter(p=>p==="K").length,blacks=customPositionBoard.filter(p=>p==="k").length;
    const queens=customPositionBoard.filter(p=>p.toLowerCase()==="q").length;
    status.textContent=whites===1&&blacks===1?("Position ready · "+queens+" queens · "+$("customTurn").value.toUpperCase()+" to move."):("Add exactly one king for each side ("+whites+" white, "+blacks+" black).");
  }
  function parseCustomPosition(fen,requireKings=true){
    const fields=String(fen||"").trim().split(/\s+/);if(fields.length<2||!/^[wb]$/.test(fields[1]))throw new Error("Choose whose turn it is.");
    const rows=fields[0].split("/");if(rows.length!==8)throw new Error("The board must have eight ranks.");
    const candidate=new Chess();candidate.clear();let wk=0,bk=0;
    rows.forEach((row,r)=>{let file=0;for(const token of row){if(/[1-8]/.test(token)){file+=Number(token);continue;}if(!/[prnbqkPRNBQK]/.test(token)||file>=8)throw new Error("Invalid piece layout.");const color=token===token.toUpperCase()?"w":"b",type=token.toLowerCase(),square=String.fromCharCode(97+file)+(8-r);if(type==="k"){if(color==="w")wk++;else bk++;}if(!candidate.put({type,color},square))throw new Error("Could not place "+token+" on "+square+".");file++;}if(file!==8)throw new Error("Each rank must contain exactly eight squares.");});
    if(requireKings&&(wk!==1||bk!==1))throw new Error("A custom game needs exactly one white king and one black king.");
    // Build the position directly so deliberately wild setups (including many
    // queens or a king already in check) can still be played.
    candidate._turn=fields[1];candidate._castling={w:0,b:0};candidate._ep_square=-1;candidate._half_moves=0;candidate._move_number=1;candidate._history=[];candidate.header("SetUp","1");candidate.header("FEN",fen);
    return candidate;
  }
  function resetCustomPosition(){customPositionBoard=customStartBoard();customPositionReady=false;$("customTurn").value="w";updateCustomPositionStatus();refreshBoard();}
  $("toggleCustomPosition")?.addEventListener("click",()=>{
    if(!customPositionEnabled){
      customPositionEnabled=true;
      $("customPositionEditor").hidden=false;
      $("toggleCustomPosition").setAttribute("aria-expanded","true");
      $("toggleCustomPosition").textContent="Finish custom setup";
      refreshBoard();
      return;
    }
    try{
      const configured=parseCustomPosition(customPositionFen(),true);
      customPositionEnabled=false;
      customPositionReady=true;
      game=configured;
      selected=null;legalTargets=[];
      $("customPositionEditor").hidden=true;
      $("toggleCustomPosition").setAttribute("aria-expanded","false");
      $("toggleCustomPosition").textContent="Edit custom position";
      $("customPositionStatus").textContent="Custom position ready. This exact board will be used for your challenge.";
      refreshBoard();
    }catch(error){
      $("customPositionStatus").textContent=error.message||"Finish setup by adding one king for each side.";
    }
  });
  $("resetCustomPosition")?.addEventListener("click",resetCustomPosition);
  $("clearCustomPosition")?.addEventListener("click",()=>{customPositionBoard=Array(64).fill(".");customPositionBoard[4]="k";customPositionBoard[60]="K";updateCustomPositionStatus();refreshBoard();});
  $("customTurn")?.addEventListener("change",updateCustomPositionStatus);
  updateCustomPositionStatus();

  let game = new Chess(), mode = "computer", selected = null, legalTargets = [], flipped = false, playerColor = "w", computerColor = "b", roomId = null, gameChannel = null, inviteChannel = null, pendingInvite = null, onlineColor = null;
  let lessonIndex = 0, lessonGame = null, currentLesson = 0, dragStart = null, dragPointerStart = null, dragHasMoved = false, rightDragStart = null, suppressBoardClickUntil = 0, boardArrows = [];
  let wins = Number(localStorage.getItem("cz_wins") || 0), xp = Number(localStorage.getItem("cz_xp") || 0);
  let clockMs={w:0,b:0}, clockLast=0, clockTimer=null, clockEnabled=false, clockExpired=false, ratedResultApplied=false, onlineTimeSeconds=60;
  let playerElo=Number(localStorage.getItem("cz_elo")||500);
  let onlinePollTimer=null, lastOnlineFen=null, onlineInitialFen=null, onlineClockStarted=false, lastAppliedPly=0, onlinePollBusy=false, onlineSyncEpoch=0, onlineReady=false;
  let resignation=null, resultDismissed=false, onlineDrawAgreed=false, drawOfferBy=null, computerReplyPending=false, beginnerReplyPending=false;
  function updateDrawOfferUI(){
    const incoming=!!drawOfferBy&&!!user&&drawOfferBy!==user.id;
    const outgoing=!!drawOfferBy&&!!user&&drawOfferBy===user.id;
    const offerButton=$("drawOfferBtn"),notice=$("drawOfferNotice"),declineButton=$("declineDrawBtn");
    if(notice)notice.hidden=!incoming;
    if(offerButton){offerButton.hidden=incoming||mode!=="online"||!roomId||onlineDrawAgreed;offerButton.textContent=outgoing?"Draw offered · waiting":"Offer draw";offerButton.disabled=outgoing;}
    if(declineButton)declineButton.hidden=!incoming;
  }
  // Immediate preview uses the same renderer and saved preferences as Settings.
  function renderBoardPreviewImmediate(){renderSettingsBoardPreview();}
  function formatClock(ms){if(ms<=0)return "0:00";const total=Math.ceil(ms/1000),m=Math.floor(total/60),sec=total%60;return m+":"+String(sec).padStart(2,"0");}
  function paintClocks(){const w=clockEnabled?formatClock(clockMs.w):"∞",b=clockEnabled?formatClock(clockMs.b):"∞";$("myClock").textContent=onlineColor==="b"?b:w;$("opponentClock").textContent=onlineColor==="b"?w:b;$("myClockLabel").textContent=onlineColor==="b"?"BLACK":"WHITE";$("opponentClockLabel").textContent=onlineColor==="b"?"WHITE":"BLACK";$("myClock").classList.toggle("clock-low",clockEnabled&&clockMs[onlineColor||"w"]<=30000);$("opponentClock").classList.toggle("clock-low",clockEnabled&&clockMs[onlineColor==="b"?"w":"b"]<=30000);}
  function stopClock(){if(clockTimer){clearInterval(clockTimer);clockTimer=null;}clockLast=0;}
  function startClock(seconds){stopClock();clockEnabled=seconds>0;clockExpired=false;clockMs={w:seconds*1000,b:seconds*1000};clockLast=Date.now();paintClocks();if(!clockEnabled)return;clockTimer=setInterval(()=>{if(clockExpired||game.game_over())return;const now=Date.now(),elapsed=now-clockLast;clockLast=now;const side=game.turn();clockMs[side]=Math.max(0,clockMs[side]-elapsed);paintClocks();if(clockMs[side]<=0){clockExpired=true;stopClock();refreshBoard();const winner=mode==="computer"?(side!==playerColor?"You":($("opponentName").textContent||"Computer")):side==="w"?"Black":"White";msg(winner+" wins on time.");}},250);}
  function selectedTimeSeconds(){return Number($("timeControl")?.value||0);}
  function setDefaultTime(seconds){if($("timeControl"))$("timeControl").value=String(seconds);document.querySelectorAll(".cc-time-tile").forEach(tile=>tile.classList.toggle("selected",Number(tile.dataset.seconds)===Number(seconds)));const tile=[...document.querySelectorAll(".cc-time-tile")].find(x=>Number(x.dataset.seconds)===Number(seconds));const info=$("ccTimeLabel");if(info&&tile){const label=tile.querySelector("strong")?.textContent||"Custom";info.textContent=seconds?label.replace(" + "," min + ")+" sec":"Custom time";}return seconds;}
  function updateEloAfterComputerGame(){if(mode!=="computer"||ratedResultApplied||(!game.game_over()&&!clockExpired))return;ratedResultApplied=true;const bot=botProfiles[$("botLevel").value]?.rating||500;const winnerColor=game.turn()==="w"?"b":"w",score=game.in_checkmate()||clockExpired?(winnerColor===playerColor?1:0):0.5;const expected=1/(1+Math.pow(10,(bot-playerElo)/400));const change=(playerElo-bot>=400&&score>0)?0:Math.round(32*(score-expected));playerElo=Math.max(100,Math.round(playerElo+change));localStorage.setItem("cz_elo",String(playerElo));$("eloRating").textContent=playerElo;$("sideUsername").textContent=playerElo+" • "+username;$("topUsername").textContent=playerElo+" • "+username;applyStaffBadges();if(supabase&&user)supabase.from("cz_profiles").update({elo:playerElo}).eq("id",user.id).then(({error})=>{if(error)console.warn("Could not sync rating:",error.message);else loadFriends();});const note=change>=0?"+"+change:String(change);$("gameResultText").textContent+=" Rating "+note+" (bot rating "+bot+").";}
  function msg(text){const el=$("globalMessage");el.textContent=text;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3000);}
  function setConnection(text,ok=false){$("connectionLabel").textContent=text;$("connectionLabel").style.color=ok?"#65d99b":"#aaa";}
  function isSafeUsername(value){
    const name=String(value||"").trim();
    if(!/^[A-Za-z0-9_]{3,18}$/.test(name)||!/[A-Za-z]/.test(name)||/^\d{8,}$/.test(name))return false;
    if(/(^|_)(admin|administrator|moderator|support|staff|system|chesszone|fuck|shit|bitch|asshole)(_|$)/i.test(name))return false;
    return true;
  }
  function isStrongPassword(password,email){
    if(password.length<12||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password)||!/[^\w]/.test(password))return false;
    const lower=password.toLowerCase(),mailPart=(email||"").split("@")[0].toLowerCase();
    if(username&&lower.includes(username.toLowerCase()))return false;
    if(mailPart.length>=3&&lower.includes(mailPart))return false;
    return true;
  }
  function resetOnlineConnection(){
    if(onlinePollTimer){clearInterval(onlinePollTimer);onlinePollTimer=null;}lastOnlineFen=null;onlineInitialFen=null;onlineClockStarted=false;lastAppliedPly=0;onlinePollBusy=false;onlineSyncEpoch++;
    onlineReady=false;
    if(gameChannel&&supabase)supabase.removeChannel(gameChannel);
    gameChannel=null;roomId=null;onlineColor=null;movePending=false;
  }
  function initSupabase(){if(!window.supabase||!SUPABASE_URL||!SUPABASE_KEY){setConnection("Offline mode");return;}if(!supabase)supabase=createChessZoneClient();supabase.auth.getSession().then(async({data,error})=>{if(error)throw error;if(!data.session){setConnection("Sign in required");return;}user=data.session.user;if(user.is_anonymous){setConnection("Finish creating your account");return;}const banCheck=await supabase.rpc("cz_my_ban_status");if(!banCheck.error&&banCheck.data?.banned){await supabase.auth.signOut();localStorage.removeItem(AUTH_STORAGE_KEY);user=null;$("app").hidden=true;$("welcome").hidden=false;$("usernameEntryMessage").textContent="This ChessZone account is banned. Reason: "+(banCheck.data.reason||"No reason provided.");setConnection("Account banned");return;}await syncProfile();await refreshStaffRole();await loadPlayerBadgeData(user.id,null);setConnection("Connected",true);loadFriends();try{subscribeInvites();}catch(inviteError){console.warn("Invitation listener setup:",inviteError);}}).catch(e=>{console.warn(e);setConnection("Offline mode");});}
  async function syncProfile(avatarOverride=null){
    if(!supabase||!user||!username)return false;
    // Preserve the cloud avatar during ordinary profile syncs. Upserting a
    // profile payload without avatar_data can otherwise replace the saved
    // photo with NULL on login or other routine syncs.
    let existing=await supabase.from("cz_profiles").select("username,elo,avatar_data,country_code,flair_code,bio,location,created_at,profile_public,allow_friend_requests,allow_game_invites,show_online_status,save_games").eq("id",user.id).maybeSingle();
    if(existing.error&&/avatar_data|column/i.test(existing.error.message)){
      existing=await supabase.from("cz_profiles").select("username,elo").eq("id",user.id).maybeSingle();
    }
    // The database profile is authoritative. Never let a username cached in
    // this browser overwrite a different account's profile during session restore.
    if(!existing.error&&isSafeUsername(existing.data?.username)){
      currentCountryCode=existing.data.country_code||"";currentFlairCode=existing.data.flair_code||"none";
      applyUsername(existing.data.username);
    }
    if(!existing.error&&Number.isFinite(Number(existing.data?.elo))&&existing.data?.elo!==null){
      playerElo=Number(existing.data.elo);localStorage.setItem("cz_elo",String(playerElo));
      $("eloRating").textContent=playerElo;$("sideUsername").textContent=playerElo+" • "+username;$("topUsername").textContent=playerElo+" • "+username;
    }
    if(existing.data){for(const key of Object.keys(czPrivacyPrefs))if(typeof existing.data[key]==="boolean")czPrivacyPrefs[key]=existing.data[key];applyPrivacyPrefs();}
    const profile={id:user.id,username,username_lower:username.toLowerCase(),elo:playerElo,updated_at:new Date().toISOString()};
    // Only an explicit photo upload may write avatar data. Never copy a
    // browser-wide cached photo into whichever account happens to sign in.
    if(typeof avatarOverride==="string"&&avatarOverride)profile.avatar_data=avatarOverride;
    else if(typeof existing.data?.avatar_data==="string"&&existing.data.avatar_data)profile.avatar_data=existing.data.avatar_data;
    let avatarSynced=!profile.avatar_data;
    let{error}=await supabase.from("cz_profiles").upsert(profile,{onConflict:"id"});
    if(error&&profile.avatar_data&&/avatar_data|column/i.test(error.message)){
      delete profile.avatar_data;
      const retry=await supabase.from("cz_profiles").upsert(profile,{onConflict:"id"});
      error=retry.error;
      if(!retry.error)console.warn("Profile picture sync needs the avatar_data database column. Run supabase-avatar-setup.sql in the Supabase SQL Editor.");
    }else if(!error&&profile.avatar_data){avatarSynced=true;}
    if(error)console.warn("Profile sync:",error.message);
    return !error&&avatarSynced;
  }
  function paintAvatar(id,data,fallback){
    const el=$(id);if(!el)return;
    el.innerHTML="";
    if(data){const img=document.createElement("img");img.src=data;img.alt="Profile picture";img.onerror=()=>{el.classList.remove("has-photo");el.innerHTML='<svg viewBox="0 0 64 64" aria-label="ChessZone profile avatar"><circle cx="32" cy="32" r="30" fill="#650018"/><path d="M20 46h24l-3-7H23zM24 35c-2-4-1-8 2-11-2-7 2-13 8-13 7 0 10 7 7 13 4 5 3 10-1 13z" fill="#fff"/><path d="M25 47h14" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';};el.append(img);el.classList.add("has-photo");}
    else{el.classList.remove("has-photo");el.innerHTML='<svg viewBox="0 0 64 64" role="img" aria-label="Default ChessZone profile picture"><circle cx="32" cy="32" r="30" fill="#650018"/><path d="M20 46h24l-3-7H23zM24 35c-2-4-1-8 2-11-2-7 2-13 8-13 7 0 10 7 7 13 4 5 3 10-1 13z" fill="#fff"/><path d="M25 47h14" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';}
  }
  function updateAvatarDisplay(avatarOverride=null){
    const saved=avatarOverride||localStorage.getItem("cz_avatar_data");
    ["avatar","topAvatar","profileAvatar","myBoardAvatar"].forEach(id=>paintAvatar(id,saved,(username||"P")[0].toUpperCase()));
  }
  function rankLabel(role){return role==="admin"||role==="admin_management"?"ADMIN":role==="operator"?"MOD":"";}
  function appendRankBadge(element,role){
    if(!element)return;
    element.querySelectorAll(".cz-rank-badge").forEach(node=>node.remove());
    const label=rankLabel(role);if(!label)return;
    const badge=document.createElement("span");badge.className="cz-rank-badge "+(label==="ADMIN"?"cz-rank-admin":"cz-rank-mod");badge.textContent=label;element.append(badge);
  }
  function applyStaffBadges(){
    const role=typeof currentStaffRole==="undefined"?null:currentStaffRole;
    applyCurrentPlayerIdentity();
    appendRankBadge($("sideUsername"),role);appendRankBadge($("topUsername"),role);
    appendRankBadge($("myBoardName"),role);appendRankBadge($("profileUsername"),role);
  }
  populateProfileIdentityControls();

  // Attach profile saving early so later startup errors cannot leave the
  // profile button inert.
  $("saveProfileDetails")?.addEventListener("click",async()=>{
    const displayName=$("changeUsername")?.value.trim()||"";
    const bio=$("profileBioInput")?.value.trim()||"";
    const location=$("profileLocationInput")?.value.trim()||"";
    const country_code=$("profileCountryInput")?.value||"";
    const flair_code=$("profileFlairInput")?.value||"none";
    const button=$("saveProfileDetails"),note=$("profileDetailsMessage");
    if(!note||!button)return;
    if(!isSafeUsername(displayName)){note.textContent="Choose a username with 3–18 letters, numbers or underscores. It must contain at least one letter.";return;}
    if(bio.length>240||location.length>60){note.textContent="About me must be 240 characters or fewer and location 60 characters or fewer.";return;}
    if(!supabase||!user){note.textContent="Sign in to save profile details to your account.";return;}
    button.disabled=true;button.textContent="Saving…";note.dataset.saved="false";note.textContent="Saving your profile…";
    try{
      const {data,error}=await supabase.from("cz_profiles").update({username:displayName,username_lower:displayName.toLowerCase(),bio,location,country_code,flair_code,updated_at:new Date().toISOString()}).eq("id",user.id).select("id").maybeSingle();
      if(error){if(error.code==="23505"||/username_lower|duplicate key/i.test(error.message||""))throw new Error("That username is already taken. Please choose another one.");throw error;}
      if(!data)throw new Error("Your profile could not be found. Please sign out and back in.");
      currentCountryCode=country_code;currentFlairCode=flair_code;
      applyUsername(displayName);applyCurrentPlayerIdentity();
      $("profileCountryInput")?.dispatchEvent(new Event("change"));
      note.textContent="Profile saved. Your username, bio, location, flag and flair are updated.";note.dataset.saved="true";
      if(typeof loadFriends==="function")loadFriends();
    }catch(error){note.textContent="Could not save profile: "+(error.message||"Please try again.");}
    finally{button.disabled=false;button.textContent="Save profile";}
  });

  function applyUsername(name){username=name;localStorage.setItem("cz_username",name);$("sideUsername").textContent=playerElo+" • "+name;$("topUsername").textContent=playerElo+" • "+name;$("myBoardName").textContent=name;$("profileUsername").textContent=name;$("changeUsername").value=name;updateAvatarDisplay();applyStaffBadges();}
  function showApp(){
    // Open the app shell first; profile/network/game initialization must not
    // be able to leave the user blocked at the welcome form.
    $("welcome").hidden=true;
    $("app").hidden=false;
    try{applyUsername(username);}catch(error){console.error("Profile UI startup:",error);}
    try{initSupabase();}catch(error){console.error("Supabase startup:",error);}
    try{prepareGameLobby();}
    catch(error){
      console.error("Game lobby startup failed:",error);
      const note=$("usernameEntryMessage");
      if(note)note.textContent="ChessZone is open, but game setup failed: "+(error?.message||String(error));
      try{game.reset();refreshBoard();}catch(boardError){console.error("Board recovery failed:",boardError);}
    }
  }
  let authMode="login";
  function authEmailForUsername(name){return name.trim().toLowerCase()+"@accounts.chesszone.invalid";}
  function setAuthMode(mode){authMode=mode;const registering=mode==="register";$("authSubmit").textContent=registering?"CREATE ACCOUNT":"LOG IN";$("authModeTitle").textContent=registering?"Create your ChessZone account":"Welcome back";$("authModeHint").textContent=registering?"Choose a unique username and password.":"Log in with your existing username and password."; $("authModeToggle").textContent=registering?"Already have an account? Log in":"New to ChessZone? Create an account";$("usernameInput").autocomplete=registering?"username":"username";$("passwordInput").autocomplete=registering?"new-password":"current-password";$("usernameEntryMessage").textContent="";}
  $("authModeToggle").addEventListener("click",()=>setAuthMode(authMode==="login"?"register":"login"));
  async function handleAuthSubmit(e){
    e.preventDefault();
    const n=$("usernameInput").value.trim(),password=$("passwordInput").value,note=$("usernameEntryMessage"),button=$("authSubmit");
    if(!isSafeUsername(n)){note.textContent="Use 3–18 letters, numbers or underscores; usernames cannot contain reserved words.";return;}
    if(password.length<8){note.textContent="Your password must be at least 8 characters.";return;}
    button.disabled=true;button.textContent=authMode==="register"?"CREATING ACCOUNT…":"LOGGING IN…";note.textContent="Connecting securely…";
    try{
      if(!window.supabase)throw new Error("The account service did not load. Refresh and try again.");
      if(!supabase)supabase=createChessZoneClient();
      const email=authEmailForUsername(n);
      let result;
      if(authMode==="register"){
        // Check the case-insensitive profile username before creating an Auth user.
        // This avoids leaving an orphan Auth account when the profile name is taken.
        const availability=await supabase.rpc("cz_username_available",{candidate_username:n});
        if(availability.error)throw new Error("Could not check username availability. Please try again in a moment.");
        if(availability.data!==true)throw new Error("That username is already in use. Log in to the existing account, or choose a different username.");
        const sessionResult=await supabase.auth.getSession();
        const existingSession=sessionResult.data?.session;
        if(existingSession?.user?.is_anonymous){
          result=await supabase.auth.updateUser({email,password,data:{username:n}});
        }else{
          result=await supabase.auth.signUp({email,password,options:{data:{username:n}}});
        }
        if(result.error)throw result.error;
        if(!result.data.session){
          note.textContent="Your account was created but Supabase is waiting for email confirmation. Because ChessZone uses username-only accounts, the owner must turn OFF Email Confirmations in Supabase: Authentication → Providers → Email. Then try creating the account again.";
          return;
        }
        user=result.data.user;
      }else{
        result=await supabase.auth.signInWithPassword({email,password});
        if(result.error)throw new Error(result.error.message==="Invalid login credentials"?"Username or password is incorrect.":result.error.message);
        user=result.data.user;
      }
      if(authMode==="login"){
        const banCheck=await supabase.rpc("cz_my_ban_status");
        if(!banCheck.error&&banCheck.data?.banned){
          await supabase.auth.signOut();localStorage.removeItem(AUTH_STORAGE_KEY);user=null;
          throw new Error("This ChessZone account is banned. Reason: "+(banCheck.data.reason||"No reason provided."));
        }
      }
      let profileResult=await supabase.from("cz_profiles").select("username,elo,avatar_data,country_code,flair_code").eq("id",user.id).maybeSingle();
      if(profileResult.error&&/avatar_data|column/i.test(profileResult.error.message))profileResult=await supabase.from("cz_profiles").select("username,elo").eq("id",user.id).maybeSingle();
      const {data:profile,error:profileError}=profileResult;
      if(profileError)throw new Error("Signed in, but the profile could not be loaded: "+profileError.message);
      currentCountryCode=profile?.country_code||"";currentFlairCode=profile?.flair_code||"none";
      if(authMode==="login"&&!profile)throw new Error("This account has no ChessZone profile yet. Contact support before creating another account.");
      if(authMode==="register"){
        playerElo=profile&&Number.isFinite(Number(profile.elo))&&profile.elo!==null?Number(profile.elo):500;
        localStorage.setItem("cz_elo",String(playerElo));
        if(profile?.avatar_data)localStorage.setItem("cz_avatar_data",profile.avatar_data);
        else localStorage.removeItem("cz_avatar_data");
        const profileRow={id:user.id,username:n,username_lower:n.toLowerCase(),elo:playerElo,updated_at:new Date().toISOString()};if(profile?.avatar_data)profileRow.avatar_data=profile.avatar_data;
        const {error}=await supabase.from("cz_profiles").upsert(profileRow,{onConflict:"id"});
        if(error)throw new Error("Account created, but profile setup failed: "+error.message);
      }else{
        username=profile.username||n;
        currentCountryCode=profile.country_code||"";currentFlairCode=profile.flair_code||"none";
        playerElo=Number.isFinite(Number(profile.elo))&&profile.elo!==null?Number(profile.elo):500;
        localStorage.setItem("cz_elo",String(playerElo));
        if(profile.avatar_data)localStorage.setItem("cz_avatar_data",profile.avatar_data);
        else localStorage.removeItem("cz_avatar_data");
      }
      username=authMode==="register"?n:(profile.username||n);
      localStorage.setItem("cz_username",username);
      $("passwordInput").value="";
      note.textContent="";
      showApp();
    }catch(error){
      console.error("ChessZone authentication:",error);
      note.textContent=error.message||"Could not authenticate. Please try again.";
    }finally{
      button.disabled=false;button.textContent=authMode==="register"?"CREATE ACCOUNT":"LOG IN";
    }
  }
  $("usernameForm").addEventListener("submit",handleAuthSubmit);
  $("logoutButton").addEventListener("click",async()=>{
    if(!supabase)return;
    const {error}=await supabase.auth.signOut();
    if(error){$("profileMessage").textContent="Could not log out: "+error.message;return;}
    localStorage.removeItem(AUTH_STORAGE_KEY);user=null;username="";currentStaffRole=null;localStorage.removeItem("cz_username");localStorage.removeItem("cz_avatar_data");
    $("app").hidden=true;$("welcome").hidden=false;$("usernameInput").value="";$("passwordInput").value="";setAuthMode("login");$("usernameInput").focus();
  });

  function navigate(page){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id==="page-"+page));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("pageTitle").textContent=({play:"Play chess",learn:"Learn chess",puzzles:"Puzzle journey",friends:"Friends",settings:"Settings",profile:"Your profile",admin:"Admin Panel"})[page];if(page==="settings"&&typeof renderSettingsBoardPreview==="function")renderSettingsBoardPreview();if(page==="profile"){refreshProfileOverview();syncLastGamesCloud().then(()=>refreshProfileOverview()).catch(error=>console.warn("Cloud match-history sync:",error.message||error));}if(page==="admin")loadAdminPanel();}
  document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
  function applySiteMode(chessComMode){
    const enabled=!!chessComMode;
    document.body.dataset.siteMode=enabled?"chesscom":"chesszone";
    // Keep the browser-tab favicon permanently red, regardless of appearance mode.
    const modeStyles=$("chesscomStylesheet");if(modeStyles)modeStyles.disabled=!enabled;
    const toggle=$("siteModeSwitch");
    if(toggle){toggle.setAttribute("aria-checked",String(enabled));toggle.classList.toggle("is-on",enabled);}
    localStorage.setItem("cz_site_mode",enabled?"chesscom":"chesszone");
  }
  applySiteMode(localStorage.getItem("cz_site_mode")==="chesscom");
  function applyAnimationsSetting(enabled){
    const on=!!enabled;
    document.documentElement.dataset.animations=on?"on":"off";
    const toggle=$("animationsSwitch");
    if(toggle){toggle.setAttribute("aria-checked",String(on));toggle.classList.toggle("is-on",on);}
    localStorage.setItem("cz_animations",on?"on":"off");
  }
  applyAnimationsSetting(localStorage.getItem("cz_animations")!=="off");
  $("animationsSwitch")?.addEventListener("click",()=>{
    const enabled=$("animationsSwitch").getAttribute("aria-checked")!=="true";
    applyAnimationsSetting(enabled);
  });
  window.czSetSiteMode=function(enabled){const body=document.body;body.classList.remove("mode-switching");void body.offsetWidth;body.classList.add("mode-switching");applySiteMode(!!enabled);refreshBoard();renderSettingsBoardPreview();renderLesson();if(typeof renderPuzzle==="function")renderPuzzle();window.setTimeout(()=>body.classList.remove("mode-switching"),850);};
  document.querySelectorAll(".cc-time-tile").forEach(tile=>tile.addEventListener("click",()=>{
    document.querySelectorAll(".cc-time-tile").forEach(x=>x.classList.toggle("selected",x===tile));
    const seconds=Number(tile.dataset.seconds||0);
    if($("timeControl"))$("timeControl").value=String(seconds);
    const label=tile.querySelector("strong")?.textContent||"Custom";
    const type=tile.querySelector("small")?.textContent||"";
    const info=$("ccTimeLabel");if(info)info.textContent=seconds?label.replace(" + "," min + ")+" sec": "Custom time";
    const rating=$("ccLobbyRating");if(rating)rating.textContent=String(playerElo);
  }));
  function syncChessComInfo(){
    const rating=String(playerElo||500);
    if($("ccLobbyRating"))$("ccLobbyRating").textContent=rating;
    if($("ccSelfName"))$("ccSelfName").textContent=username||"You";
    if($("ccSelfRating"))$("ccSelfRating").textContent=rating+" rating";
    if($("ccOpponentName"))$("ccOpponentName").textContent=$("opponentName")?.textContent||"Opponent";
    if($("ccOpponentRating"))$("ccOpponentRating").textContent=$("opponentInfo")?.textContent||"Opponent";
  }
  setInterval(syncChessComInfo,1200);syncChessComInfo();

  function getPieceSet(){const saved=localStorage.getItem("cz_piece_set")||"chessnut";return ["chessnut","fantasy","spatial","celtic"].includes(saved)?saved:"chessnut";}
  function boardHTML(el, g, opts={}){if(!el||!g)return;el.innerHTML="";el.dataset.theme=localStorage.getItem("cz_board_theme")||"crimson";el.dataset.pieceSet=getPieceSet();const boardFlipped=opts.flipped??flipped;const files=boardFlipped?["h","g","f","e","d","c","b","a"]:["a","b","c","d","e","f","g","h"];const ranks=boardFlipped?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1],hist=g.history({verbose:true}),last=hist.length?hist[hist.length-1]:null,boardState=g.board(),checkSquare=g.in_check()?(()=>{for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=boardState[r][f];if(p&&p.type==="k"&&p.color===g.turn())return "abcdefgh"[f]+(8-r);}return null;})():null;for(let ri=0;ri<8;ri++)for(let fi=0;fi<8;fi++){const sq=files[fi]+ranks[ri],piece=g.get(sq),color=piece?piece.color:null;const div=document.createElement("button");div.type="button";div.className="square "+(((ri+fi)%2===0)?"light":"dark");div.dataset.square=sq;if(czGamePrefs.highlightLastMove&&last&&(sq===last.from||sq===last.to))div.classList.add("last-move");if(czGamePrefs.highlightCheck&&sq===checkSquare)div.classList.add("in-check");div.addEventListener("pointerdown",e=>{if(opts.customSetup)return;if(e.button===0){dragStart=sq;dragPointerStart={x:e.clientX,y:e.clientY};dragHasMoved=false;const p=g.get(sq);if(p&&p.color===g.turn()){document.onpointermove=ev=>{if(!dragHasMoved&&Math.hypot(ev.clientX-dragPointerStart.x,ev.clientY-dragPointerStart.y)<8)return;if(!dragHasMoved){dragHasMoved=true;const source=el.querySelector("[data-square=\""+sq+"\"] .chess-piece");if(!source)return;const ghost=source.cloneNode(true),rect=div.getBoundingClientRect(),pieceSize=rect.width*.9,pieceFilter=getComputedStyle(source).filter;ghost.style.cssText="position:fixed;z-index:99999;pointer-events:none;width:"+pieceSize+"px;height:"+pieceSize+"px;left:"+(ev.clientX-pieceSize/2)+"px;top:"+(ev.clientY-pieceSize/2)+"px;object-fit:contain;filter:"+pieceFilter+" drop-shadow(0 5px 5px #0008)";ghost.id="cz-drag-piece";document.body.append(ghost);source.style.opacity=".15";}const ghost=document.getElementById("cz-drag-piece");if(ghost){ghost.style.left=(ev.clientX-ghost.offsetWidth/2)+"px";ghost.style.top=(ev.clientY-ghost.offsetHeight/2)+"px";}};}}else if(e.button===2)rightDragStart=sq;});div.addEventListener("pointerup",e=>{if(opts.customSetup)return;const dest=document.elementFromPoint(e.clientX,e.clientY)?.closest?.("[data-square]")?.dataset.square;if(e.button===2&&rightDragStart){const from=rightDragStart;rightDragStart=null;if(dest&&dest!==from){const existing=boardArrows.findIndex(a=>a.from===from&&a.to===dest);if(existing>=0)boardArrows.splice(existing,1);else boardArrows.push({from,to:dest});drawBoardArrows(el,boardFlipped);}return;}if(e.button!==0||!dragStart)return;const from=dragStart,didDrag=dragHasMoved;dragStart=null;dragPointerStart=null;dragHasMoved=false;document.onpointermove=null;document.getElementById("cz-drag-piece")?.remove();const sourceImg=el.querySelector("[data-square=\""+from+"\"] .chess-piece");if(sourceImg)sourceImg.style.opacity="";if(!dest){refreshBoard();return;}if(!didDrag||dest===from){if(typeof opts.onSquare==="function")opts.onSquare(from);suppressBoardClickUntil=Date.now()+350;return;}suppressBoardClickUntil=Date.now()+350;const canMove=g.get(from)?.color===g.turn()&&g.moves({square:from,verbose:true}).some(m=>m.to===dest);if(canMove&&opts.onDrag)opts.onDrag(from,dest);else{selected=null;legalTargets=[];refreshBoard();}});div.addEventListener("contextmenu",e=>e.preventDefault());if (piece) {
  const pieceSet = getPieceSet();
  div.classList.add(piece.color === "w" ? "white-piece" : "black-piece");
  const img = document.createElement("img");
  img.className = "chess-piece";
  const chessComPieces=document.body.dataset.siteMode==="chesscom"&&pieceSet==="chessnut";
  img.src = chessComPieces
    ? "https://images.chesscomfiles.com/chess-themes/pieces/neo/150/" + piece.color + piece.type + ".png"
    : pieceSet === "chessnut" ? "pieces/chessnut/" + piece.color + piece.type.toUpperCase() + ".svg" : "pieces/" + pieceSet + "/" + piece.type + ".svg";
  img.alt = (piece.color === "w" ? "White " : "Black ") + piece.type;
  img.draggable = false;
  let chessComFallbackTried=false;
  img.onerror = () => {
    if(chessComPieces&&!chessComFallbackTried){chessComFallbackTried=true;img.src="https://www.chess.com/chess-themes/pieces/neo/150/"+piece.color+piece.type+".png";return;}
    img.onerror=null;
    const glyphs={k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"};
    const fallback=document.createElement("span");fallback.className="chess-piece-glyph";fallback.textContent=glyphs[piece.type]||"?";
    if(img.parentNode===div)div.replaceChild(fallback,img);
  };
  div.append(img);
}if(opts.selected===sq)div.classList.add("selected");if(opts.targets?.includes(sq))div.classList.add(piece?"capture":"legal");if(czGamePrefs.showCoordinates&&fi===0){const rankLabel=document.createElement("span");rankLabel.className="coord";rankLabel.textContent=ranks[ri];div.append(rankLabel);}if(czGamePrefs.showCoordinates&&ri===7){const fileLabel=document.createElement("span");fileLabel.className="coord-file";fileLabel.textContent=files[fi];div.append(fileLabel);}div.onclick = function(e) {
  e.preventDefault();
  e.stopPropagation();
  if (boardArrows.length) { boardArrows=[]; drawBoardArrows(el,boardFlipped); }
  if (typeof opts.onSquare === "function") {
    opts.onSquare(sq);
  }
};el.append(div);}drawBoardArrows(el,boardFlipped);}
  function drawBoardArrows(el,isFlipped){if(!el)return;const old=el.querySelector(".board-arrows");if(old)old.remove();if(!boardArrows.length)return;const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("class","board-arrows");svg.setAttribute("viewBox","0 0 800 800");const defs=document.createElementNS(ns,"defs"),marker=document.createElementNS(ns,"marker");marker.setAttribute("id","czArrowHead");marker.setAttribute("markerWidth","8");marker.setAttribute("markerHeight","8");marker.setAttribute("refX","5");marker.setAttribute("refY","3");marker.setAttribute("orient","auto");const tip=document.createElementNS(ns,"path");tip.setAttribute("d","M0,0 L0,6 L6,3 z");tip.setAttribute("fill","#e8bd54");marker.append(tip);defs.append(marker);svg.append(defs);const files=isFlipped?["h","g","f","e","d","c","b","a"]:["a","b","c","d","e","f","g","h"],ranks=isFlipped?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];for(const a of boardArrows){const x1=(files.indexOf(a.from[0])+.5)*100,y1=(ranks.indexOf(Number(a.from[1]))+.5)*100,x2=(files.indexOf(a.to[0])+.5)*100,y2=(ranks.indexOf(Number(a.to[1]))+.5)*100;if(x1<0||y1<0||x2<0||y2<0)continue;const line=document.createElementNS(ns,"line");Object.entries({x1,y1,x2,y2,stroke:"#e8bd54","stroke-width":9,"stroke-linecap":"round","marker-end":"url(#czArrowHead)"}).forEach(([k,v])=>line.setAttribute(k,v));svg.append(line);}el.append(svg);}
  let lastGameSavedForMatch=false;
  function loadLastGames(){try{const data=JSON.parse(localStorage.getItem("cz_last_games")||"[]");return Array.isArray(data)?data.filter(x=>x&&x.kind).slice(0,30):[];}catch(error){return[];}}
  function renderLastGames(){
    const list=$("lastGamesList"),count=$("lastGamesCount");if(!list||!count)return;
    const matches=loadLastGames();count.textContent=String(matches.length);list.innerHTML="";
    if(!matches.length){const empty=document.createElement("p");empty.className="muted small-text last-games-empty";empty.textContent="Your bot and online games will appear here after you finish a match.";list.append(empty);return;}
    matches.forEach(match=>{
      const row=document.createElement("article");row.className="last-game-row";
      const players=document.createElement("div");players.className="last-game-players";
      const you=document.createElement("strong");you.className="last-game-you";you.textContent=match.username||username||"You";
      const versus=document.createElement("span");versus.className="last-game-versus";versus.textContent="vs";
      const opponent=document.createElement("strong");opponent.className="last-game-opponent";opponent.textContent=match.opponent||"Opponent";
      const kind=document.createElement("small");kind.textContent=match.kind==="bot"?"COMPUTER":match.kind==="local"?"LOCAL":"ONLINE";
      const date=document.createElement("small");date.className="last-game-date";date.textContent=new Date(match.time).toLocaleDateString(undefined,{month:"short",day:"numeric"});
      players.append(you,versus,opponent,kind,date);
      const score=document.createElement("div");score.className="last-game-score "+(match.result==="win"?"is-win":match.result==="loss"?"is-loss":"is-draw");
      const top=document.createElement("strong");top.textContent=match.youScore||"½";const line=document.createElement("span");line.textContent="—";const bottom=document.createElement("strong");bottom.textContent=match.opponentScore||"½";score.append(top,line,bottom);
      row.append(players,score);
      if(match.pgn){const reviewButton=document.createElement("button");reviewButton.type="button";reviewButton.className="last-game-review";reviewButton.textContent="Review";reviewButton.addEventListener("click",()=>window.czOpenSavedReview(match));row.append(reviewButton);}
      list.append(row);
    });
  }
  async function syncLastGamesCloud(){
    if(!supabase||!user){renderLastGames();return false;}
    try{
      // Upload locally retained games too, so opening Profile migrates existing
      // history instead of requiring the player to finish another match.
      const local=loadLastGames();
      if(local.length){
        const rows=local.map(m=>({user_id:user.id,local_game_id:String(m.id),username:m.username||username||"Player",opponent:m.opponent||"Opponent",game_kind:m.kind||"online",result:m.result||"draw",you_score:m.youScore||"½",opponent_score:m.opponentScore||"½",fen:m.fen||null,pgn:m.pgn||null,white:m.white||null,black:m.black||null,rating_w:m.ratingW||1200,rating_b:m.ratingB||1200,played_at:new Date(Number(m.time)||Date.now()).toISOString()}));
        const uploaded=await supabase.from("cz_game_history").upsert(rows,{onConflict:"user_id,local_game_id"});
        if(uploaded.error)throw uploaded.error;
      }
      const {data,error}=await supabase.from("cz_game_history").select("local_game_id,username,opponent,game_kind,result,you_score,opponent_score,fen,pgn,white,black,rating_w,rating_b,played_at").eq("user_id",user.id).order("played_at",{ascending:false}).limit(10);
      if(error)throw error;
      const cachedById=new Map(local.map(m=>[String(m.id),m]));
      const records=(data||[]).map(m=>{const cached=cachedById.get(String(m.local_game_id))||{};return{id:m.local_game_id,username:m.username,opponent:m.opponent,kind:m.game_kind,result:m.result,youScore:m.you_score,opponentScore:m.opponent_score,fen:m.fen,time:new Date(m.played_at).getTime(),pgn:m.pgn||cached.pgn,white:m.white||cached.white,black:m.black||cached.black,ratingW:m.rating_w||cached.ratingW||1200,ratingB:m.rating_b||cached.ratingB||1200};});
      localStorage.setItem("cz_last_games",JSON.stringify(records));
      renderLastGames();
      if($("profileMessage"))$("profileMessage").textContent=records.length?"Showing your latest "+records.length+" cloud-saved games.":"No completed games saved to your ChessZone profile yet.";
      return true;
    }catch(error){
      console.warn("Cloud match history unavailable:",error.message||error);
      renderLastGames();
      if($("profileMessage"))$("profileMessage").textContent="Cloud history needs the one-time database setup (supabase-game-history-setup.sql). Your device history is still shown.";
      return false;
    }
  }
  function saveFinishedMatch(){
    if(lastGameSavedForMatch||!gameStarted||!["computer","online","local"].includes(mode))return;
    if(!(game.game_over()||clockExpired||resignation||onlineDrawAgreed))return;
    lastGameSavedForMatch=true;
    let result="draw",youScore="½",opponentScore="½";
    if(resignation){
      const youWon=mode==="online"?resignation.winnerColor===onlineColor:mode==="computer"?resignation.winnerColor===playerColor:resignation.winner==="You";
      if(youWon){result="win";youScore="1";opponentScore="0";}else if(resignation.winner!=="Draw"){result="loss";youScore="0";opponentScore="1";}
    }else if(clockExpired||game.in_checkmate()){
      const winnerSide=game.turn()==="w"?"b":"w",youWon=mode==="online"?winnerSide===onlineColor:mode==="computer"?winnerSide===playerColor:winnerSide==="w";
      result=youWon?"win":"loss";youScore=youWon?"1":"0";opponentScore=youWon?"0":"1";
    }else if(game.in_draw()||onlineDrawAgreed){result="draw";}
    const record={id:Date.now()+"-"+Math.random().toString(36).slice(2,7),kind:mode==="computer"?"bot":mode==="local"?"local":"online",username:username||"You",opponent:mode==="computer"?"Computer · "+($("opponentName").textContent||$("botLevel").value):mode==="local"?"Local · White vs Black":($("opponentName").textContent||"Online opponent"),result,youScore,opponentScore,fen:game.fen(),pgn:game.pgn(),white:mode==="online"?(onlineColor==="w"?(username||"You"):($("opponentName").textContent||"Opponent")):mode==="computer"?(playerColor==="w"?(username||"You"):($("opponentName").textContent||"Computer")):(username||"White"),black:mode==="online"?(onlineColor==="b"?(username||"You"):($("opponentName").textContent||"Opponent")):mode==="computer"?(playerColor==="b"?(username||"You"):($("opponentName").textContent||"Computer")):"Black",ratingW:mode==="online"?1200:playerElo,ratingB:mode==="computer"?(botProfiles[$("botLevel").value]?.rating||500):1200,time:Date.now()};
    window.czFinishedGameReview={pgn:record.pgn,white:record.white,black:record.black,ratingW:record.ratingW,ratingB:record.ratingB,mode:record.kind};
    if(czPrivacyPrefs.save_games){
      const history=loadLastGames();history.unshift(record);
      try{localStorage.setItem("cz_last_games",JSON.stringify(history.slice(0,30)));}catch(error){console.warn("Could not save match history:",error);}
      renderLastGames();
      if(supabase&&user)syncLastGamesCloud().then(()=>loadPlayerBadgeData(user.id,null));
    }else{
      renderLastGames();
    }
  }
  function refreshBoard(){
    if(customPositionEnabled){let setupGame;try{setupGame=parseCustomPosition(customPositionFen(),false);}catch(_){setupGame=game;}boardHTML($("chessboard"),setupGame,{customSetup:true,onSquare:placeCustomPositionSquare});}
    else boardHTML($("chessboard"),game,{selected,targets:legalTargets,onSquare:clickMain,onDrag:dragMain});
    renderMoves();
    const over=game.game_over()||clockExpired||!!resignation||onlineDrawAgreed,overlay=$("gameResultOverlay");
    if(over)saveFinishedMatch();
    if(over){
      stopClock();
      if(!resultDismissed){
        let title="Draw!",detail="The game ended in a draw.",mark="½";
        if(resignation){title=resignation.winner+" wins by resignation";detail=resignation.resigned+" resigned.";mark=resignation.online?(resignation.winnerColor==="w"?"1–0":"0–1"):(resignation.winner==="White"?"1–0":"0–1");}
        else if(clockExpired){
          const winner=game.turn()==="w"?"b":"w";
          const who=mode==="computer"?(winner===playerColor?"You":($("opponentName").textContent||"Computer")):winner==="w"?(mode==="online"?(onlineColor==="w"?"You":$("opponentName").textContent):"White"):(mode==="online"?(onlineColor==="b"?"You":$("opponentName").textContent):"Black");
          title=who==="You"?"You won on time!":who+" won on time!";detail="The clock reached zero.";mark=winner==="w"?"1–0":"0–1";
        }else if(game.in_checkmate()){
          const winner=game.turn()==="w"?"b":"w";
          const who=mode==="computer"?(winner===playerColor?"You":($("opponentName").textContent||"Computer")):winner==="w"?(mode==="online"?(onlineColor==="w"?"You":$("opponentName").textContent):"White"):(mode==="online"?(onlineColor==="b"?"You":$("opponentName").textContent):"Black");
          title=who==="You"?"You won!":who+" won!";detail="Checkmate. The king has no legal escape.";mark=winner==="w"?"1–0":"0–1";
        }else if(game.in_stalemate()){title="Draw by stalemate";detail="The player to move has no legal moves, but is not in check.";}
        else if(game.in_threefold_repetition()){title="Draw by repetition";detail="The same position occurred three times.";}
        else if(hasInsufficientMaterial(game)){title="Draw — insufficient material";detail="Neither side has enough material to force checkmate.";}
        else if(game.in_draw()){title="Draw";detail="Draw under the 50-move rule or another chess rule.";}
        $("gameResultTitle").textContent=title;
        $("gameResultText").textContent=detail;
        $("gameResultMark").textContent=mark;
        $("gameResultEyebrow").textContent=resignation?"RESIGNATION":clockExpired?"TIME EXPIRED":game.in_checkmate()?"CHECKMATE":"GAME OVER";
        overlay.hidden=false;
      }
    }else if(overlay){overlay.hidden=true;}
    paintClocks();updateEloAfterComputerGame();
    $("gameStatus").textContent=resignation?"Game over — "+resignation.winner+" wins by resignation":clockExpired?"Game over — time expired":game.in_checkmate()?"Checkmate — "+(mode==="computer"?((game.turn()==="w"?"b":"w")===playerColor?"You":($("opponentName").textContent||"Computer")):(game.turn()==="w"?"Black":"White"))+" wins":game.in_stalemate()?"Draw by stalemate":game.in_threefold_repetition()?"Draw by threefold repetition":hasInsufficientMaterial(game)?"Draw by insufficient material":game.in_draw()?"Draw under the chess rules":game.in_check()?(game.turn()==="w"?"White":"Black")+" is in check":(game.turn()==="w"?"White":"Black")+" to move";
    $("myTurn").textContent=game.turn()==="w"?"WHITE":"BLACK";$("opponentTurn").textContent=game.turn()==="b"?"BLACK":"WHITE";
  }

  // chess.js 0.10.3 does not expose in_insufficient_material(); implement it locally.
  function hasInsufficientMaterial(position){
    const pieces=[];
    for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=position.board()[r][c];if(p&&p.type!=="k")pieces.push({type:p.type,color:p.color,square:[r,c]});}
    if(pieces.length===0)return true;
    if(pieces.some(p=>p.type==="p"||p.type==="r"||p.type==="q"))return false;
    if(pieces.length===1&&(pieces[0].type==="b"||pieces[0].type==="n"))return true;
    if(pieces.every(p=>p.type==="b")){
      const colors=pieces.map(p=>(p.square[0]+p.square[1])%2);
      return colors.every(color=>color===colors[0]);
    }
    return false;
  }
  function normalizeOpeningMove(move){return String(move||"").replace(/[+#?!]+/g,"").replace(/e\.p\./gi,"").trim();}
  function updateOpeningName(history){
    const label=$("openingName");if(!label)return;
    const played=(history||game.history()).map(normalizeOpeningMove);
    if(!played.length){label.textContent="Starting Position";label.title="No moves played yet";return;}
    const book=Array.isArray(window.CZ_OPENINGS)?window.CZ_OPENINGS:[];
    let best=null,bestLength=0;
    for(const entry of book){
      const line=entry.moves;
      if(!Array.isArray(line)||line.length<bestLength||line.length>played.length)continue;
      let matches=true;
      for(let i=0;i<line.length;i++){if(normalizeOpeningMove(line[i])!==played[i]){matches=false;break;}}
      if(matches&&(line.length>bestLength||(line.length===bestLength&&(!best||entry.name.length>best.name.length)))){
        best=entry;bestLength=line.length;
      }
    }
    label.textContent=best?best.name:"Unclassified opening";
    label.title=best?"ECO "+best.eco+" · "+bestLength+" half-moves matched":"No matching opening in the local opening book";
  }
  function renderMoves(){const hist=game.history();$("moveCount").textContent=hist.length;updateOpeningName(hist);$("moveHistory").innerHTML="";if(!hist.length){$("moveHistory").innerHTML='<p class="muted small-text">Your moves will appear here.</p>';return;}for(let i=0;i<hist.length;i+=2){const row=document.createElement("div");row.className="move-row";row.innerHTML=`<span class="move-num">${i/2+1}.</span><span>${hist[i]||""}</span><span>${hist[i+1]||""}</span>`;$("moveHistory").append(row);}}
  console.log("TURN CHECK:", {mode, onlineColor, gameTurn: game.turn()});
  console.log("ONLINE CHECK:", mode, onlineColor, game.turn());
  

function dragMain(from,to){if(!gameStarted){msg("Press Start game to begin.");return;}if(game.game_over()||clockExpired)return;if(mode==="computer"&&game.turn()!==playerColor)return;if(mode==="online"&&(!roomId||!onlineColor||movePending))return;if(mode==="online"&&onlineColor!==game.turn()){syncOnlineBoardForInput(from,to);return;}requestPlayerMove(from,to);}
function searchBotPosition(position, depth, alpha, beta, maximizingBlack){
  if(depth<=0||position.game_over())return evalForBlack(position);
  const moves=position.moves({verbose:true});
  if(!moves.length)return evalForBlack(position);
  if(maximizingBlack){
    let best=-Infinity;
    for(const move of moves){
      position.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
      const score=searchBotPosition(position,depth-1,alpha,beta,false);
      position.undo();if(score>best)best=score;if(best>alpha)alpha=best;if(beta<=alpha)break;
    }
    return best;
  }
  let best=Infinity;
  for(const move of moves){
    position.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
    const score=searchBotPosition(position,depth-1,alpha,beta,true);
    position.undo();if(score<best)best=score;if(best<beta)beta=best;if(beta<=alpha)break;
  }
  return best;
}
let stockfishWorker=null,stockfishReadyPromise=null,stockfishActiveRequest=null,stockfishQueue=Promise.resolve();
const STOCKFISH_CDN_BASE="https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/";
function ensureStockfishWorker(){
  if(stockfishReadyPromise)return stockfishReadyPromise;
  const engineStatus=$("botEngineStatus");if(engineStatus)engineStatus.textContent="Warming up Stockfish 19…";
  stockfishReadyPromise=new Promise((resolve,reject)=>{
    const bootstrap='var Module={locateFile:function(path){return '+JSON.stringify(STOCKFISH_CDN_BASE)+'+path;}};importScripts('+JSON.stringify(STOCKFISH_CDN_BASE+"stockfish-19-lite-single.js")+');';
    try{
      const blob=new Blob([bootstrap],{type:"text/javascript"});
      stockfishWorker=new Worker(URL.createObjectURL(blob));
      let readyTimer=setTimeout(()=>{if(stockfishWorker)stockfishWorker.terminate();stockfishWorker=null;stockfishReadyPromise=null;const status=$("botEngineStatus");if(status)status.textContent="Stockfish could not load; a lighter local fallback will play.";reject(new Error("Stockfish took too long to start"));},20000);
      stockfishWorker.onmessage=event=>{
        const line=String(event.data||"").trim();
        if(line==="uciok"){stockfishWorker.postMessage("setoption name Threads value 1");stockfishWorker.postMessage("setoption name Hash value 32");stockfishWorker.postMessage("isready");return;}
        if(line==="readyok"){clearTimeout(readyTimer);const status=$("botEngineStatus");if(status)status.textContent="Stockfish 19 ready · fast background engine";resolve(stockfishWorker);return;}
        if(line.startsWith("info ")&&stockfishActiveRequest&&line.includes(" pv ")){
          const pvMatch=line.match(/\bmultipv (\d+)/),depthMatch=line.match(/\bdepth (\d+)/),scoreMatch=line.match(/\bscore (cp|mate) (-?\d+)/),pv=line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
          if(pv){const slot=pvMatch?Number(pvMatch[1]):1;const depth=depthMatch?Number(depthMatch[1]):0;const score=scoreMatch?(scoreMatch[1]==="mate"?(Number(scoreMatch[2])>0?100000:-100000):Number(scoreMatch[2])):0;const previous=stockfishActiveRequest.candidates.get(slot);if(!previous||depth>=previous.depth)stockfishActiveRequest.candidates.set(slot,{move:pv[1],score,depth});}
        }
        if(line.startsWith("bestmove ")&&stockfishActiveRequest){
          const request=stockfishActiveRequest;stockfishActiveRequest=null;clearTimeout(request.timer);
          const move=line.split(/\s+/)[1];const candidates=[...request.candidates.values()].sort((a,b)=>b.score-a.score);
          request.resolve({best:move&&move!=="(none)"?move:null,candidates});
        }
      };
      stockfishWorker.onerror=event=>{
        const error=new Error(event.message||"Stockfish worker failed");
        clearTimeout(readyTimer);
        if(stockfishActiveRequest){clearTimeout(stockfishActiveRequest.timer);stockfishActiveRequest.reject(error);stockfishActiveRequest=null;}
        const status=$("botEngineStatus");if(status)status.textContent="Stockfish unavailable; local fallback active.";
        if(stockfishWorker)stockfishWorker.terminate();
        stockfishWorker=null;stockfishReadyPromise=null;reject(error);
      };
      stockfishWorker.postMessage("uci");
    }catch(error){stockfishReadyPromise=null;reject(error);}
  });
  return stockfishReadyPromise;
}
function getStockfishBestMove(fen,skill=10,movetime=180){
  const task=stockfishQueue.then(async()=>{
    const worker=await ensureStockfishWorker();
    return new Promise((resolve,reject)=>{
      if(stockfishActiveRequest){reject(new Error("Stockfish is already thinking"));return;}
      stockfishActiveRequest={resolve,reject,candidates:new Map(),timer:setTimeout(()=>{
        if(stockfishActiveRequest){const request=stockfishActiveRequest;stockfishActiveRequest=null;worker.postMessage("stop");request.resolve({best:null,candidates:[]});}
      },Math.max(5000,movetime*10))};
      worker.postMessage("setoption name Skill Level value "+Math.max(0,Math.min(20,skill)));
      worker.postMessage("setoption name MultiPV value 5");
      worker.postMessage("position fen "+fen);
      worker.postMessage("go movetime "+Math.max(100,movetime));
    });
  });
  stockfishQueue=task.catch(()=>null);
  return task;
}
const czReviewEngineCache=window.czReviewEngineCache||(window.czReviewEngineCache={});
let czReviewIdleHandle=null,czReviewEvalPending=new Set();
function cacheReviewEngineResult(fen,result){
  if(!fen||!result)return;
  const top=(result.candidates||[])[0],best=result.best||top?.move;
  if(!best&&!top)return;
  const turn=fen.split(" ")[1],score=Number(top?.score||0);
  czReviewEngineCache[fen]={bestUci:best||"",cp:turn==="b"?-score:score,depth:Number(top?.depth||0),at:Date.now()};
}
function scheduleBackgroundReviewEvaluation(fen){
  if(!fen||czReviewEngineCache[fen]||czReviewEvalPending.has(fen)||document.hidden)return;
  const run=()=>{
    czReviewIdleHandle=null;
    if(document.hidden||computerReplyPending||mode==="computer"&&game.turn()==="b")return;
    if(czReviewEngineCache[fen]||czReviewEvalPending.has(fen))return;
    czReviewEvalPending.add(fen);
    getStockfishBestMove(fen,8,75).then(result=>cacheReviewEngineResult(fen,result)).catch(()=>{}).finally(()=>czReviewEvalPending.delete(fen));
  };
  if("requestIdleCallback" in window)czReviewIdleHandle=requestIdleCallback(run,{timeout:1800});
  else czReviewIdleHandle=setTimeout(run,900);
}
document.addEventListener("visibilitychange",()=>{if(document.hidden&&czReviewIdleHandle!==null){if("cancelIdleCallback" in window)cancelIdleCallback(czReviewIdleHandle);else clearTimeout(czReviewIdleHandle);czReviewIdleHandle=null;}});
function uciForMove(move){return move.from+move.to+(move.promotion||"");}
function chooseFallbackComputerMove(){
  const level=$("botLevel").value,legal=game.moves({verbose:true});
  if(!legal.length)return null;
  if(level==="Beginner"||level==="Worstfish")return legal[Math.floor(Math.random()*legal.length)];
  let best=legal[0],bestScore=-Infinity;
  const depth=level==="Easy"?1:level==="Intermediate"?1:2;
  for(const move of legal){
    const position=new Chess(game.fen());
    if(!position.move({from:move.from,to:move.to,promotion:move.promotion||"q"}))continue;
    let score=searchBotPosition(position,depth-1,-Infinity,Infinity,false);
    if(move.captured)score+=pieceValue[move.captured]||0;
    if(position.in_check())score+=35;
    if(score>bestScore){bestScore=score;best=move;}
  }
  return best;
}
function openingBookCandidates(legalMoves){
  const history=game.history().map(normalizeOpeningMove);
  if(history.length>=18||!Array.isArray(window.CZ_OPENINGS))return [];
  const matching=new Set();
  for(const entry of window.CZ_OPENINGS){
    const line=entry.moves;
    if(!Array.isArray(line)||line.length<=history.length||line.length>18)continue;
    let matches=true;
    for(let i=0;i<history.length;i++){
      if(normalizeOpeningMove(line[i])!==history[i]){matches=false;break;}
    }
    if(matches)matching.add(normalizeOpeningMove(line[history.length]));
  }
  return legalMoves.filter(move=>matching.has(normalizeOpeningMove(move.san)));
}
function chooseVariedBotMove(pool,profile){
  if(!pool.length)return null;
  const windowSize=profile.choiceWindow??0;
  const bestScore=pool[0].score;
  const nearBest=pool.filter(item=>bestScore-item.score<=windowSize);
  const choices=nearBest.length?nearBest:pool.slice(0,1);
  const weights=choices.map((item,index)=>1/(1+index*index));
  let roll=Math.random()*weights.reduce((sum,value)=>sum+value,0);
  for(let i=0;i<choices.length;i++){roll-=weights[i];if(roll<=0)return choices[i].move;}
  return choices[0].move;
}
async function chooseComputerMove(){
  const level=$("botLevel").value,profile=botProfiles[level]||botProfiles.Beginner;
  const legal=game.moves({verbose:true});if(!legal.length)return null;
  // The weakest bot is intentionally unpredictable; other bots use different
  // Stockfish skill settings and choose among several strong book continuations.
  if(level==="Worstfish")return legal[Math.floor(Math.random()*legal.length)];
  if(level==="Beginner"&&Math.random()<(profile.randomChance||0))return legal[Math.floor(Math.random()*legal.length)];
  try{
    const result=await getStockfishBestMove(game.fen(),profile.skill??10,profile.thinkMs);
    cacheReviewEngineResult(game.fen(),result);
    const candidates=(result&&result.candidates||[])
      .map(item=>({...item,move:legal.find(move=>uciForMove(move)===item.move)}))
      .filter(item=>item.move)
      .sort((a,b)=>b.score-a.score);
    if(candidates.length){
      // Prefer engine-approved moves that continue a recognised opening line.
      // This creates real repertoire variety without choosing illegal book moves.
      const bookMoves=openingBookCandidates(legal);
      const bookPool=candidates.filter(item=>bookMoves.some(move=>uciForMove(move)===uciForMove(item.move)));
      const selected=chooseVariedBotMove(bookPool.length?bookPool:candidates,profile);
      if(selected)return selected;
    }
    if(result&&result.best){const found=legal.find(move=>uciForMove(move)===result.best);if(found)return found;}
  }catch(error){console.warn("Stockfish unavailable; using local fallback:",error);}
  return chooseFallbackComputerMove();
}
function showBrilliantMove(){
  const badge=$("brilliantMoveToast");if(!badge)return;
  badge.hidden=false;badge.classList.remove("brilliant-pop");void badge.offsetWidth;badge.classList.add("brilliant-pop");
  clearTimeout(window.czBrilliantTimer);window.czBrilliantTimer=setTimeout(()=>{badge.hidden=true;},2600);
}
function maybeShowBrilliantMove(beforeFen,move){
  if(!move||move.color!=="w")return;
  const isCapture=!!move.captured;
  const isSacrificePiece=["n","b","r","q"].includes(move.piece);
  if(!isCapture&&!isSacrificePiece)return;
  const afterFen=game.fen();
  const canBeTaken=game.moves({verbose:true}).some(reply=>reply.color==="b"&&reply.to===move.to&&reply.captured);
  // Captures are included because Game Review can classify a strong, non-engine-
  // top capture as brilliant too. Non-captures must be a genuine sacrifice.
  if(!isCapture&&!canBeTaken)return;
  getStockfishBestMove(beforeFen,20,320).then(result=>{
    if(!result||!result.best||mode!=="computer"||game.fen()!==afterFen)return;
    const played=uciForMove(move);
    const brilliantCapture=isCapture&&result.best!==played;
    const brilliantSacrifice=!isCapture&&result.best===played&&canBeTaken;
    if(brilliantCapture||brilliantSacrifice)showBrilliantMove();
  }).catch(error=>console.debug("Brilliant move check skipped:",error));
}
function scheduleComputerReply(){
  if(mode!=="computer"||game.turn()!==computerColor||game.game_over()||clockExpired||computerReplyPending)return;
  computerReplyPending=true;
  const positionFen=game.fen();
  const profile=botProfiles[$("botLevel").value]||botProfiles.Beginner;
  $("gameStatus").textContent=profile.name+" is thinking…";
  setTimeout(async()=>{
    try{
      if(mode!=="computer"||game.turn()!==computerColor||game.game_over()||clockExpired||game.fen()!==positionFen)return;
      const choice=await chooseComputerMove();
      if(mode!=="computer"||game.turn()!==computerColor||game.game_over()||clockExpired||game.fen()!==positionFen)return;
      const legal=game.moves({verbose:true});
      const selectedMove=choice&&legal.find(m=>m.from===choice.from&&m.to===choice.to&&(m.promotion||"")===(choice.promotion||""));
      const moveToPlay=selectedMove||legal[0];
      if(moveToPlay){
        const played=game.move({from:moveToPlay.from,to:moveToPlay.to,promotion:moveToPlay.promotion||"q"});
        if(played)scheduleBackgroundReviewEvaluation(game.fen());
        if(!played&&legal[0])game.move({from:legal[0].from,to:legal[0].to,promotion:legal[0].promotion||"q"});
        selected=null;legalTargets=[];boardArrows=[];refreshBoard();
      }
    }catch(error){
      console.error("Computer engine error; using legal fallback:",error);
      const legal=game.moves({verbose:true});
      if(mode==="computer"&&game.turn()===computerColor&&legal.length){const fallback=legal[Math.floor(Math.random()*legal.length)];game.move({from:fallback.from,to:fallback.to,promotion:fallback.promotion||"q"});refreshBoard();}
    }finally{computerReplyPending=false;}
  },90);
}

function isPromotionMove(from,to){const piece=game.get(from);return !!piece&&piece.type==="p"&&(/[18]$/.test(to));}
function showPromotionPicker(from,to,onChoose){
  document.getElementById("cz-promotion-picker")?.remove();
  const pawn=game.get(from);if(!pawn)return;
  const target=document.querySelector('[data-square="'+to+'"]');if(!target)return;
  const rect=target.getBoundingClientRect(),picker=document.createElement("div");
  picker.id="cz-promotion-picker";picker.className="cz-promotion-picker "+(pawn.color==="w"?"promote-white":"promote-black");
  picker.setAttribute("role","group");picker.setAttribute("aria-label","Choose promotion piece");
  const order=pawn.color==="w"?["q","r","b","n"]:["n","b","r","q"],symbols={q:"♛",r:"♜",b:"♝",n:"♞"},names={q:"Queen",r:"Rook",b:"Bishop",n:"Knight"};
  order.forEach(type=>{
    const button=document.createElement("button");button.type="button";button.className="cz-promotion-choice";button.setAttribute("aria-label","Promote to "+names[type]);button.title=names[type];
    const image=document.createElement("img");image.alt="";image.draggable=false;
    const set=getPieceSet(),chessComPieces=document.body.dataset.siteMode==="chesscom"&&set==="chessnut";
    image.src=chessComPieces?"https://images.chesscomfiles.com/chess-themes/pieces/neo/150/"+pawn.color+type+".png":set==="chessnut"?"pieces/chessnut/"+pawn.color+type.toUpperCase()+".svg":"pieces/"+set+"/"+type+".svg";
    image.onerror=()=>{image.remove();const glyph=document.createElement("span");glyph.textContent=symbols[type];glyph.className="cz-promotion-glyph";button.append(glyph);};
    button.append(image);button.addEventListener("click",()=>{picker.remove();document.removeEventListener("keydown",escapePromotion);onChoose(type);});
    picker.append(button);
  });
  const escapePromotion=e=>{if(e.key==="Escape"){picker.remove();document.removeEventListener("keydown",escapePromotion);selected=null;legalTargets=[];refreshBoard();}};
  document.addEventListener("keydown",escapePromotion);
  picker.style.left=Math.max(8,Math.min(window.innerWidth-rect.width-8,rect.left))+"px";
  const height=rect.width*4;
  let top=pawn.color==="w"?rect.bottom:rect.top-height;
  top=Math.max(8,Math.min(window.innerHeight-height-8,top));
  picker.style.top=top+"px";picker.style.width=rect.width+"px";picker.style.setProperty("--promotion-square",rect.width+"px");
  document.body.append(picker);
  picker.querySelector("button")?.focus();
}
function completePlayerMove(from,to,promotion){
  const beforeFen=game.fen(),move=game.move({from,to,promotion});
  selected=null;legalTargets=[];
  if(!move){refreshBoard();return;}
  boardArrows=[];scheduleBackgroundReviewEvaluation(game.fen());
  if(mode==="computer"&&move.color===playerColor)maybeShowBrilliantMove(beforeFen,move);
  if(mode==="computer"&&game.turn()===computerColor)scheduleComputerReply();
  refreshBoard();if(mode==="online")sendOnlineMove();
}
function requestPlayerMove(from,to){
  if(isPromotionMove(from,to)&&!czGamePrefs.autoQueen){
    showPromotionPicker(from,to,promotion=>completePlayerMove(from,to,promotion));
    return;
  }
  completePlayerMove(from,to,"q");
}

function onlinePlyFromFen(fen){const fields=String(fen||"").split(/\s+/),turn=fields[1],fullmove=Number(fields[5]);if((turn!=="w"&&turn!=="b")||!Number.isInteger(fullmove)||fullmove<1)return 0;return turn==="b"?2*(fullmove-1)+1:2*(fullmove-1);}
function onlineExpectedTurn(){return (lastAppliedPly+1)%2===1?"w":"b";}
async function syncOnlineBoardForInput(square,dragTo=null){
  if(onlineInputSyncBusy||mode!=="online"||!roomId||!supabase||!onlineColor)return;
  onlineInputSyncBusy=true;
  $("onlineMessage").textContent="Checking the latest move from the game server…";
  try{
    const result=await supabase.from("cz_games")
      .select("fen,pgn,current_turn,status").eq("id",roomId).maybeSingle();
    if(result.error)throw result.error;
    const saved=result.data;
    if(!saved||saved.status!=="playing"||!saved.fen)throw new Error("The online game is no longer active.");
    const moveLog=await supabase.from("cz_game_moves").select("ply").eq("game_id",roomId).order("ply",{ascending:false}).limit(1);
    if(moveLog.error)throw moveLog.error;
    lastAppliedPly=Math.max(Number(moveLog.data?.[0]?.ply)||0,onlinePlyFromFen(saved.fen));
    if(!onlineFenEquivalent(saved.fen,game.fen())){
      if(!await restoreOnlineMoveHistory(saved,roomId))throw new Error("Could not synchronize the latest board position.");
      lastOnlineFen=saved.fen;selected=null;legalTargets=[];boardArrows=[];
      refreshBoard();
    }
    if(game.turn()===onlineColor){
      $("onlineMessage").textContent="Your turn. Board synchronized.";
      if(dragTo)dragMain(square,dragTo);else clickMain(square);
    }else{
      $("onlineMessage").textContent="Waiting for your opponent to move.";
      msg("The server confirms it is still your opponent's turn.");
    }
  }catch(error){
    console.warn("Online turn input sync:",error.message);
    $("onlineMessage").textContent="Could not refresh the game turn. Please try again.";
    msg("Could not synchronize the latest move. Try again.");
  }finally{onlineInputSyncBusy=false;}
}

function clickMain(sq) {
  if(Date.now()<suppressBoardClickUntil)return;
  if(!gameStarted){msg("Press Start game to begin.");return;}
  if (game.game_over()||clockExpired) return;
  if(mode==="computer"&&game.turn()!==playerColor)return;
  if (mode === "online") {
    if (!roomId) { msg("You are not connected to an online game."); return; }
    if (!roomId || !onlineColor) { msg("The online room is not loaded yet. Please wait for the room to open."); return; }
    if (movePending) { msg("Sending your move. Please wait."); return; }
    if (onlineColor !== game.turn()) { syncOnlineBoardForInput(sq); return; }
  }

  const piece = game.get(sq);

  if (selected && legalTargets.includes(sq)) {requestPlayerMove(selected,sq);return;}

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


 let gameStarted=false;
 function prepareGameLobby(){gameStarted=false;$("ccGameInfo").hidden=true;stopClock();resetOnlineConnection();mode="computer";onlineColor=null;roomId=null;game.reset();selected=null;legalTargets=[];boardArrows=[];$("gameModeCard").hidden=false;$("gameToolsPanel").hidden=true;$("changeModeBtn").hidden=true;$("resignBtn").hidden=true;$("drawOfferBtn").hidden=true;$("leaveGame").hidden=true;paintBotProfile();refreshBoard();}
 function startComputerGame(hideModePanel=false,showTools=true){ensureStockfishWorker().catch(()=>{});lastGameSavedForMatch=false;onlineDrawAgreed=false;drawOfferBy=null;gameStarted=true;$("ccGameInfo").hidden=false;$("gameToolsPanel").hidden=!showTools;$("resignBtn").hidden=false;resetOnlineConnection();resignation=null;resultDismissed=false;computerReplyPending=false;beginnerReplyPending=false;ratedResultApplied=false;startClock(selectedTimeSeconds());$("gameModeCard").hidden=!!hideModePanel;$("changeModeBtn").hidden=!hideModePanel;boardArrows=[];mode="computer";playerColor=$("botColor")?.value==="b"?"b":"w";computerColor=playerColor==="w"?"b":"w";game.reset();flipped=playerColor==="b";selected=null;legalTargets=[];onlineColor=null;try{paintBotProfile();}catch(error){console.error("Bot portrait could not load:",error);$("opponentName").textContent="ChessZone Bot";$("opponentInfo").textContent="Computer opponent";} $("myBoardInfo").textContent=playerColor==="w"?"White pieces":"Black pieces";$("leaveGame").hidden=true;refreshBoard();if(computerColor==="w")scheduleComputerReply();}
  function startLocalGame(hideModePanel=false){lastGameSavedForMatch=false;onlineDrawAgreed=false;drawOfferBy=null;gameStarted=true;$("ccGameInfo").hidden=false;$("gameToolsPanel").hidden=false;$("resignBtn").hidden=false;resetOnlineConnection();resignation=null;resultDismissed=false;ratedResultApplied=true;startClock(selectedTimeSeconds());$("gameModeCard").hidden=!!hideModePanel;$("changeModeBtn").hidden=!hideModePanel;boardArrows=[];mode="local";game.reset();flipped=false;onlineColor=null;paintAvatar("opponentBoardAvatar",null,"♚");$("opponentName").textContent="Local player";$("opponentInfo").textContent="Black pieces";$("myBoardInfo").textContent="White pieces";$("leaveGame").hidden=true;refreshBoard();}
  const botProfiles = {
    Beginner:{name:"Rookie",rating:150,tagline:"Learning the rules",tone:"#4b718c",skill:0,thinkMs:90,randomChance:.18,choiceWindow:180,avatar:0},
    Easy:{name:"Scout",rating:400,tagline:"A friendly first rival",tone:"#477b62",skill:2,thinkMs:100,randomChance:.04,choiceWindow:90,avatar:1},
    Intermediate:{name:"Tactician",rating:800,tagline:"Looks for simple plans",tone:"#8a713d",skill:5,thinkMs:260,choiceWindow:45,avatar:2},
    Club:{name:"Maya · Club Player",rating:1100,tagline:"Solid development and tactics",tone:"#397b83",skill:7,thinkMs:300,choiceWindow:32,avatar:8},
    Advanced:{name:"Strategist",rating:1300,tagline:"Calculates tactics and plans",tone:"#854b56",skill:9,thinkMs:320,choiceWindow:24,avatar:3},
    Expert:{name:"Valkyrie",rating:1700,tagline:"Sharp tactical challenger",tone:"#7c5aa6",skill:13,thinkMs:360,choiceWindow:14,avatar:4},
    FIDE:{name:"Noah · FIDE Master",rating:2000,tagline:"Accurate calculation and strategy",tone:"#326c9a",skill:15,thinkMs:420,choiceWindow:10,avatar:9},
    Master:{name:"Grandmaster Kai",rating:2100,tagline:"Precise positional play",tone:"#b18b4c",skill:17,thinkMs:480,choiceWindow:7,avatar:5},
    Champion:{name:"Elena · Champion",rating:2400,tagline:"Elite tournament-strength play",tone:"#9b5b39",skill:19,thinkMs:520,choiceWindow:3,avatar:10},
    Stockfish:{name:"Stockfish 19",rating:2800,tagline:"Stockfish 19 · WebAssembly",tone:"#59627f",skill:20,thinkMs:600,choiceWindow:1,avatar:6},
    Legend:{name:"The Legend",rating:3000,tagline:"Maximum engine strength",tone:"#41506b",skill:20,thinkMs:750,choiceWindow:0,avatar:11},
    Worstfish:{name:"Worstfish",rating:1,tagline:"A chaotic blunder machine",tone:"#75508b",skill:0,thinkMs:90,randomChance:1,avatar:7}
  };
  function paintBotProfile(){
    const level=$("botLevel").value,profile=botProfiles[level]||botProfiles.Beginner;
    $("opponentName").textContent=profile.name;
    $("opponentInfo").textContent="Computer · "+profile.rating+" Elo";
    const host=$("opponentBoardAvatar");
    host.classList.add("bot-face");host.style.setProperty("--bot-tone",profile.tone);
    host.setAttribute("aria-label",profile.name+" portrait");
    const hair=[
      '<path d="M12 30Q8 3 33 4Q58 4 51 34L44 20 34 15 22 22 18 37Z" fill="#20202a"/>',
      '<path d="M13 30Q12 8 32 7Q52 8 51 30L45 22 20 22Z" fill="#5b3325"/><path d="M14 13L7 3 25 10M48 13L57 3 40 10" fill="#5b3325"/>',
      '<path d="M13 29Q10 5 32 5Q54 5 51 29L45 18 19 18Z" fill="#171923"/><path d="M18 10L32 2 46 10" fill="none" stroke="#d4b16a" stroke-width="4"/>',
      '<path d="M12 32Q8 1 34 4Q58 5 51 34L45 18 38 13 19 24Z" fill="#4a202b"/>',
      '<path d="M12 31Q8 3 33 4Q55 4 52 33L44 17 20 18Z" fill="#d4d7df"/><path d="M15 12L5 2M49 12L59 2" stroke="#d4d7df" stroke-width="5"/>',
      '<path d="M12 32Q8 2 32 4Q58 3 52 35L44 16 19 17Z" fill="#24202a"/><path d="M18 10Q32 17 47 10" stroke="#b18b4c" stroke-width="5" fill="none"/>',
      '<path d="M10 30Q7 2 32 3Q58 2 54 34L45 19 18 19Z" fill="#33394b"/><path d="M22 8L32 1 42 8" stroke="#8ba4d7" stroke-width="3" fill="none"/>',
      '<path d="M12 30Q8 4 32 5Q56 4 52 32L44 20 20 20Z" fill="#3c244c"/><path d="M12 17L4 10M52 17L60 10" stroke="#b58bd5" stroke-width="4"/>',
      '<path d="M10 31Q7 5 31 4Q55 4 54 32L46 18 18 20Z" fill="#202c39"/><path d="M18 8L10 2M46 8L55 2" stroke="#5bc2c9" stroke-width="4"/>',
      '<path d="M11 31Q8 3 33 4Q56 4 53 33L44 17 20 19Z" fill="#6b3828"/><path d="M18 9Q32 17 47 8" stroke="#d7a66a" stroke-width="4" fill="none"/>',
      '<path d="M10 31Q8 2 32 3Q57 3 54 34L45 18 19 18Z" fill="#20202b"/><path d="M15 14L7 5M49 14L57 5" stroke="#d89a68" stroke-width="5"/>',
      '<path d="M10 31Q8 3 32 3Q56 3 54 33L45 18 18 19Z" fill="#26354d"/><path d="M13 13L32 2 51 13" stroke="#8ba4d7" stroke-width="3" fill="none"/>'
    ];
    const eye=profile.avatar===7?"<path d='M21 31l6 2m10-2l6-2' stroke='#241a2c' stroke-width='3' stroke-linecap='round'/>":"<circle cx='25' cy='32' r='2.2' fill='#241a2c'/><circle cx='39' cy='32' r='2.2' fill='#241a2c'/>";
    host.innerHTML='<svg viewBox="0 0 64 64" role="img" aria-hidden="true"><defs><linearGradient id="botBg" x2="1" y2="1"><stop stop-color="'+profile.tone+'"/><stop offset="1" stop-color="#17131d"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#botBg)"/><circle cx="49" cy="12" r="8" fill="#fff" opacity=".12"/><path d="M5 64Q8 44 32 43Q56 44 59 64" fill="#17151d"/><path d="M17 28Q17 10 32 10Q47 10 47 28V38Q45 53 32 54Q19 53 17 38Z" fill="#d9a17e"/>'+hair[profile.avatar]+'<path d="M18 29Q23 26 29 29M35 29Q41 26 46 29" stroke="#33242a" stroke-width="2" fill="none"/>'+eye+'<path d="M27 44Q32 47 37 44" stroke="#854b56" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M8 57L18 50 22 64M56 57L46 50 42 64" fill="'+profile.tone+'"/></svg>';
  }
  $("botLevel").addEventListener("change",()=>{paintBotProfile();ensureStockfishWorker().catch(()=>{});});
  const pieceValue={p:100,n:320,b:330,r:500,q:900,k:20000};
  function evalForBlack(ch){if(ch.game_over()){if(ch.in_checkmate())return ch.turn()==="w"?100000:-100000;if(ch.in_draw())return 0;}let score=0;for(const row of ch.board())for(const p of row)if(p)score+=(p.color==="b"?1:-1)*pieceValue[p.type];if(ch.in_check())score+=ch.turn()==="w"?18:-18;return score;}
 async function resignOnlineGame(){
    if(!gameStarted||!roomId||!user||!onlineColor){msg("Join an online game before resigning.");return;}
    if(game.game_over()||resignation)return;
    if(czGamePrefs.confirmResign&&!window.confirm("Resign this online game?"))return;
    const button=$("resignBtn");button.disabled=true;
    try{
      const response=await supabase.rpc("cz_resign_game",{game_id:roomId});
      if(response.error)throw response.error;
      resignation={resigned:username||"You",winner:$("opponentName").textContent,online:true,winnerColor:onlineColor==="w"?"b":"w"};
      stopClock();refreshBoard();
      $("onlineMessage").textContent="You resigned. The game has ended.";
    }catch(error){msg("Online resignation could not be saved: "+error.message+" (apply the online resignation SQL setup).");}
    finally{button.disabled=false;}
  }
  function startNewGameFromResult(){
    if(mode==="online"){
      stopClock();resetOnlineConnection();roomId=null;onlineReady=false;onlineColor=null;
      onlineDrawAgreed=false;drawOfferBy=null;resignation=null;clockExpired=false;
      resultDismissed=false;gameStarted=false;$("ccGameInfo").hidden=true;game.reset();flipped=false;selected=null;legalTargets=[];
      $("gameResultOverlay").hidden=true;$("gameToolsPanel").hidden=true;$("gameModeCard").hidden=false;
      $("changeModeBtn").hidden=true;$("drawOfferBtn").hidden=true;$("resignBtn").hidden=true;$("leaveGame").hidden=true;
      $("drawOfferBtn").disabled=false;$("drawOfferBtn").textContent="Offer draw";
      document.querySelectorAll(".mode-tab").forEach(tab=>tab.classList.toggle("selected",tab.dataset.mode==="online"));
      ["computerControls","localControls","onlineControls"].forEach(id=>$(id).hidden=id!=="onlineControls");
      $("onlineMessage").textContent="The drawn game has ended. Send a new challenge to start another online game.";
      refreshBoard();
      return;
    }
    if(mode==="local")startLocalGame($("gameModeCard").hidden);
    else startComputerGame($("gameModeCard").hidden);
  }
  document.addEventListener("click",function(resultButtonEvent){const button=resultButtonEvent.target.closest("#resultNewGameButton,#resultCloseButton,#resultReviewButton");if(!button)return;resultButtonEvent.preventDefault();resultButtonEvent.stopPropagation();if(button.id==="resultNewGameButton"){if(czGamePrefs.confirmNewGame&&!window.confirm("Start a new game?"))return;startNewGameFromResult();return;}if(button.id==="resultCloseButton"){resultDismissed=true;$("gameResultOverlay").hidden=true;return;}if(button.id==="resultReviewButton"){if(typeof window.czOpenFinishedReview==="function")window.czOpenFinishedReview();else alert("Game Review is still loading. Please refresh the page.");}});$("changeModeBtn").onclick=()=>{stopClock();$("gameResultOverlay").hidden=true;$("gameToolsPanel").hidden=true;$("gameModeCard").hidden=false;$("changeModeBtn").hidden=true;};function startGameWithConfirmation(start){if(czGamePrefs.confirmNewGame&&gameStarted&&!game.game_over()&&!clockExpired&&!resignation&&game.history().length&&!window.confirm("Start a new game? Your current game will end."))return;start(true);}
  $("startComputer").onclick=()=>startGameWithConfirmation(startComputerGame);$("startLocal").onclick=()=>startGameWithConfirmation(startLocalGame);$("botColor")?.addEventListener("change",()=>{playerColor=$("botColor").value==="b"?"b":"w";computerColor=playerColor==="w"?"b":"w";flipped=playerColor==="b";$("myBoardInfo").textContent=playerColor==="w"?"White pieces":"Black pieces";refreshBoard();});$("flipBtn").onclick=()=>{flipped=!flipped;refreshBoard();};$("resignBtn").onclick=()=>{if(mode==="online"){resignOnlineGame();return;}if(!gameStarted||game.game_over()||clockExpired||resignation)return;if(czGamePrefs.confirmResign&&!window.confirm("Resign this game?"))return;const resigned=mode==="computer"?"You":(game.turn()==="w"?"White":"Black");const winner=mode==="computer"?"Computer":(game.turn()==="w"?"Black":"White");resignation={resigned,winner};stopClock();refreshBoard();};
  document.querySelectorAll(".mode-tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".mode-tab").forEach(x=>x.classList.toggle("selected",x===b));mode=b.dataset.mode;setDefaultTime(mode==="computer"?0:600);$("resignBtn").hidden=mode==="online"&&!roomId;$("drawOfferBtn").hidden=mode!=="online"||!roomId;["computer","local","online"].forEach(x=>$((x==="computer"?"computerControls":x==="local"?"localControls":"onlineControls")).hidden=x!==mode);if(mode==="online"){$("opponentName").textContent="Online opponent";$("opponentInfo").textContent="Waiting for invitation or room";}});
  let friendRows=[];
  async function loadFriendHistory(friend,host){
    host.innerHTML="";
    const note=document.createElement("p");note.className="tiny muted";note.textContent="Loading profile and recent games…";host.append(note);
    if(!supabase){note.textContent="ChessZone is offline. Reconnect to view this player's cloud history.";return;}
    let profileResult=await supabase.from("cz_profiles").select("username,elo,avatar_data,country_code,flair_code,bio,location,created_at").eq("id",friend.id).maybeSingle();
    if(profileResult.error&&/avatar_data|column/i.test(profileResult.error.message))profileResult=await supabase.from("cz_profiles").select("username,elo").eq("id",friend.id).maybeSingle();
    if(profileResult.error){note.textContent="Could not load this player's profile: "+profileResult.error.message;return;}
    const profile=profileResult.data||friend;
    host.innerHTML="";
    const head=document.createElement("div");head.className="friend-stats-profile";
    const photo=document.createElement("div");photo.className="avatar friend-stats-avatar";
    if(profile.avatar_data){const img=document.createElement("img");img.src=profile.avatar_data;img.alt=(profile.username||friend.username)+" profile photo";img.onerror=()=>{photo.textContent=(profile.username||friend.username||"F")[0].toUpperCase();};photo.append(img);}else photo.textContent=(profile.username||friend.username||"F")[0].toUpperCase();
    const details=document.createElement("div");details.className="friend-stats-identity";
    const title=document.createElement("strong");title.textContent=profile.username||friend.username;decoratePlayerName(title,profile.country_code,profile.flair_code);
    const elo=document.createElement("span");elo.textContent=(Number(profile.elo)||friend.elo||500)+" ELO";
    details.append(title,elo);head.append(photo,details);host.append(head);
    if(profile.bio||profile.location){const about=document.createElement("p");about.className="friend-profile-about";about.textContent=[profile.bio,profile.location].filter(Boolean).join(" · ");host.append(about);}
    const badgeHost=document.createElement("div");badgeHost.className="cz-badge-grid cz-friend-badge-grid";host.append(badgeHost);
    const friendBadges=await loadPlayerBadgeData(friend.id,badgeHost);
    if(friendBadges?.[0])appendRankBadge(title,friendBadges[0].staff_role);
    const heading=document.createElement("h4");heading.className="friend-stats-history-title";heading.textContent="Last Games";host.append(heading);
    const {data,error}=await supabase.from("cz_game_history").select("local_game_id,opponent,game_kind,result,you_score,opponent_score,played_at").eq("user_id",friend.id).order("played_at",{ascending:false}).limit(10);
    if(error){const empty=document.createElement("p");empty.className="tiny muted";empty.textContent=/relation .* does not exist|not find the table/i.test(error.message)?"Game history database setup is not complete yet.":"History could not be loaded: "+error.message;host.append(empty);return;}
    if(!data?.length){const empty=document.createElement("p");empty.className="tiny muted";empty.textContent="No cloud-saved games yet.";host.append(empty);return;}
    const games=document.createElement("div");games.className="friend-stats-games";
    data.forEach(match=>{const row=document.createElement("div");row.className="friend-stats-game";const textBox=document.createElement("div");textBox.className="friend-stats-game-info";const opponent=document.createElement("strong");opponent.textContent="vs "+(match.opponent||"Opponent");const meta=document.createElement("small");meta.textContent=(match.game_kind==="bot"?"Computer":match.game_kind==="local"?"Local":"Online")+" · "+new Date(match.played_at).toLocaleDateString(undefined,{month:"short",day:"numeric"});textBox.append(opponent,meta);const score=document.createElement("strong");score.className="friend-stats-result "+(match.result==="win"?"is-win":match.result==="loss"?"is-loss":"");score.textContent=(match.you_score||"½")+"–"+(match.opponent_score||"½");row.append(textBox,score);games.append(row);});
    host.append(games);
  }
  function renderFriendsPage(){
    const list=$("friendsPageList");if(!list)return;list.innerHTML="";$("friendsCount").textContent=String(friendRows.length);
    if(!friendRows.length){const empty=document.createElement("p");empty.className="muted small-text";empty.textContent="No friends yet. Add someone by username below or from the Online tab.";list.append(empty);return;}
    friendRows.forEach(friend=>{
      const row=document.createElement("div");row.className="friend-page-row";
      const avatar=document.createElement("div");avatar.className="avatar friend-page-avatar";
      const fallback=(friend.username||"F")[0].toUpperCase();
      const showFallback=()=>{avatar.classList.remove("has-photo");avatar.textContent=fallback;};
      if(friend.avatar_data){const img=document.createElement("img");img.src=friend.avatar_data;img.alt=friend.username+" profile picture";img.onerror=showFallback;avatar.classList.add("has-photo");avatar.append(img);}else showFallback();
      const info=document.createElement("div");info.className="friend-page-info";const name=document.createElement("button");name.type="button";name.className="friend-name-toggle";name.textContent=friend.username;decoratePlayerName(name,friend.country_code,friend.flair_code);name.setAttribute("aria-expanded","false");const sub=document.createElement("small");sub.textContent="Tap name for actions";info.append(name,sub);const rating=document.createElement("span");rating.className="friend-elo";rating.textContent=friend.elo+" ELO";row.append(avatar,info,rating);
      const expansion=document.createElement("div");expansion.className="friend-expanded-actions";expansion.hidden=true;
      const actions=document.createElement("div");actions.className="friend-action-buttons";
      const challenge=document.createElement("button");challenge.type="button";challenge.className="primary";challenge.textContent="Challenge";
      challenge.onclick=()=>{navigate("play");const playPage=$("page-play");if(playPage)playPage.classList.add("active");document.querySelectorAll(".page").forEach(page=>{if(page!==playPage)page.classList.remove("active");});document.querySelectorAll(".nav-link").forEach(link=>link.classList.toggle("active",link.dataset.page==="play"));const onlineTab=document.querySelector(".mode-tab[data-mode=\"online\"]");if(onlineTab)onlineTab.click();$("inviteUsername").value=friend.username;if($("inviteColor"))$("inviteColor").value="random";$("onlineMessage").textContent="Sending a challenge to "+friend.username+"…";sendInvite();};
      const stats=document.createElement("button");stats.type="button";stats.className="secondary";stats.textContent="Stats";
      const statsPanel=document.createElement("div");statsPanel.className="friend-stats-panel";statsPanel.hidden=true;
      stats.onclick=()=>{statsPanel.hidden=!statsPanel.hidden;stats.textContent=statsPanel.hidden?"Stats":"Hide stats";if(!statsPanel.dataset.loaded&&!statsPanel.hidden){statsPanel.dataset.loaded="1";loadFriendHistory(friend,statsPanel);}};
      actions.append(challenge,stats);expansion.append(actions,statsPanel);
      name.onclick=()=>{expansion.hidden=!expansion.hidden;name.setAttribute("aria-expanded",String(!expansion.hidden));if(expansion.hidden)statsPanel.hidden=true;};
      list.append(row,expansion);
    });
  }
  function renderFriends(){
    const select=$("friendSelect"),chosen=select.value;
    select.innerHTML="";
    const first=document.createElement("option");first.value="";first.textContent=friendRows.length?"Choose a friend":"No friends yet";select.append(first);
    friendRows.forEach(friend=>{const option=document.createElement("option");option.value=friend.id;option.textContent=(friend.elo??500)+" • "+(countryFlagEmoji(friend.country_code)?countryFlagEmoji(friend.country_code)+" ":"")+(flairIcons[friend.flair_code]||"")+(friend.flair_code&&friend.flair_code!=="none"?" ":"")+friend.username;select.append(option);});
    if(friendRows.some(f=>f.id===chosen))select.value=chosen;
    $("removeFriendButton").disabled=!select.value;
  }
  async function loadFriends(){
    if(!supabase||!user)return;
    const {data,error}=await supabase.from("cz_friends").select("user_low,user_high,created_at").or("user_low.eq."+user.id+",user_high.eq."+user.id).order("created_at",{ascending:false});
    if(error){const message=/relation .* does not exist|not find the table/i.test(error.message)?"Friends table is missing. Run supabase-friends-setup.sql in Supabase first.":"Friends list unavailable: "+error.message;$("friendsMessage").textContent=message;if($("friendsPageMessage"))$("friendsPageMessage").textContent=message;return;}
    const ids=(data||[]).map(row=>row.user_low===user.id?row.user_high:row.user_low);
    if(!ids.length){friendRows=[];renderFriends();renderFriendsPage();$("friendsMessage").textContent="No friends yet. Add someone by username.";return;}
    let profileQuery=await supabase.from("cz_profiles").select("id,username,elo,avatar_data,country_code,flair_code").in("id",ids);
    if(profileQuery.error&&/avatar_data|column/i.test(profileQuery.error.message))profileQuery=await supabase.from("cz_profiles").select("id,username,elo").in("id",ids);
    if(profileQuery.error){const message="Could not load friend names: "+profileQuery.error.message;$("friendsMessage").textContent=message;if($("friendsPageMessage"))$("friendsPageMessage").textContent=message;return;}
    friendRows=(profileQuery.data||[]).map(p=>({id:p.id,username:p.username||"Unknown player",avatar_data:p.avatar_data||null,country_code:p.country_code||"",flair_code:p.flair_code||"none",elo:Number(p.elo)||500})).sort((a,b)=>a.username.localeCompare(b.username));
    renderFriends();renderFriendsPage();$("friendsMessage").textContent=friendRows.length+" friend"+(friendRows.length===1?"":"s")+" saved to your account.";if($("friendsPageMessage"))$("friendsPageMessage").textContent=friendRows.length?friendRows.length+" friend"+(friendRows.length===1?"":"s")+" loaded.":"No friends yet. Add someone by username.";
  }
  async function removeSelectedFriend(){
    const friendId=$("friendSelect").value;if(!friendId||!supabase||!user)return;
    const low=user.id<friendId?user.id:friendId, high=user.id<friendId?friendId:user.id;
    const {error}=await supabase.from("cz_friends").delete().eq("user_low",low).eq("user_high",high);
    if(error){$("friendsMessage").textContent="Could not remove friend: "+error.message;return;}
    $("inviteUsername").value="";await loadFriends();$("friendsMessage").textContent="Friend removed.";
  }
  $("friendSelect").addEventListener("change",()=>{const friend=friendRows.find(f=>f.id===$("friendSelect").value);if(friend)$("inviteUsername").value=friend.username;$("removeFriendButton").disabled=!friend;});

  $("removeFriendButton").addEventListener("click",removeSelectedFriend);
  async function addFriendFromPage(){
    const button=$("friendsPageAddButton"),field=$("friendsPageAddInput"),status=$("friendsPageMessage");
    const name=field.value.trim();
    if(!supabase||!user){status.textContent="Your account is not connected. Sign in, then try again.";return;}
    if(!isSafeUsername(name)){status.textContent="Enter a valid username (3–18 letters, numbers or underscores).";field.focus();return;}
    button.disabled=true;button.textContent="ADDING…";status.textContent="Looking up "+name+"…";
    try{
      const lookup=await supabase.from("cz_profiles").select("id,username,allow_friend_requests").eq("username_lower",name.toLowerCase()).maybeSingle();
      if(lookup.error)throw new Error("Username lookup failed: "+lookup.error.message);
      const profile=lookup.data;
      if(!profile){status.textContent="User not found. They must create/open ChessZone and save a username first.";return;}
      if(profile.id===user.id){status.textContent="You cannot add your own account.";return;}
      if(profile.allow_friend_requests===false){status.textContent=profile.username+" is not accepting friend requests.";return;}
      const low=user.id<profile.id?user.id:profile.id,high=user.id<profile.id?profile.id:user.id;
      const inserted=await supabase.from("cz_friends").upsert({user_low:low,user_high:high},{onConflict:"user_low,user_high",ignoreDuplicates:true});
      if(inserted.error)throw new Error("Friend save failed: "+inserted.error.message);
      field.value="";await loadFriends();
      status.textContent=profile.username+" is now in your friends list.";
    }catch(error){console.error("ChessZone add friend:",error);status.textContent=error.message||"Could not add friend. Check your connection and friend-table setup.";}
    finally{button.disabled=false;button.textContent="Add friend";}
  }
  $("friendsPageAddButton").addEventListener("click",addFriendFromPage);
  $("friendsPageAddInput").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();addFriendFromPage();}});


  let currentStaffRole=null,adminUserCache=[];
  const staffRoles=["admin","admin_management","operator"];
  async function refreshStaffRole(){
    if(!supabase||!user){currentStaffRole=null;showAdminNavigation();return;}
    const {data,error}=await supabase.rpc("cz_my_staff_role");
    currentStaffRole=error?null:data||null;
    showAdminNavigation();applyStaffBadges();
  }
  function showAdminNavigation(){
    const allowed=staffRoles.includes(currentStaffRole);
    if($("adminNavLink"))$("adminNavLink").hidden=!allowed;
    if(!allowed&&document.querySelector("#page-admin.active"))navigate("profile");
  }
  function adminStatus(message){if($("adminStatus"))$("adminStatus").textContent=message;}
  function adminCanManageRoles(){return currentStaffRole==="admin"||currentStaffRole==="admin_management";}
  async function loadAdminPanel(){
    if(!staffRoles.includes(currentStaffRole)){adminStatus("Your account does not have staff permissions.");return;}
    adminStatus("Loading registered players…");
    const {data,error}=await supabase.rpc("cz_admin_list_users");
    if(error){adminStatus("Could not load players: "+error.message);return;}
    adminUserCache=Array.isArray(data)?data:[];
    const banned=adminUserCache.filter(p=>p.banned).length,staff=adminUserCache.filter(p=>staffRoles.includes(p.role)).length;
    $("adminUserCount").textContent=String(adminUserCache.length);$("adminBanCount").textContent=String(banned);$("adminStaffCount").textContent=String(staff);
    adminStatus("Loaded "+adminUserCache.length+" registered player profiles.");
    renderAdminUsers();
    await Promise.all([loadAdminOverview(),loadAdminAudit()]);
  }
  async function loadAdminOverview(){
    const {data,error}=await supabase.rpc("cz_admin_dashboard");
    if(error){adminStatus("Player directory loaded; overview unavailable: "+error.message);return;}
    $("adminNewPlayerCount").textContent=String(data.new_players_7d??0);
    $("adminGamesWeekCount").textContent=String(data.games_7d??0);
    $("adminAuditWeekCount").textContent=String(data.audit_events_7d??0);
    $("adminUserCount").textContent=String(data.total_players??adminUserCache.length);
    $("adminBanCount").textContent=String(data.active_bans??adminUserCache.filter(p=>p.banned).length);
    $("adminStaffCount").textContent=String(data.staff_count??adminUserCache.filter(p=>staffRoles.includes(p.role)).length);
  }
  function adminAuditLabel(action){
    return ({elo_adjusted:"ELO adjusted",player_banned:"Player banned",player_unbanned:"Player unbanned",staff_role_changed:"Staff role changed"})[action]||"Admin action";
  }
  async function loadAdminAudit(){
    const status=$("adminAuditStatus"),host=$("adminAuditList");
    status.textContent="Loading recent activity…";host.innerHTML="";
    const {data,error}=await supabase.rpc("cz_admin_list_audit",{limit_count:30});
    if(error){status.textContent="Could not load audit log: "+error.message;return;}
    const rows=Array.isArray(data)?data:[];
    status.textContent=rows.length+" recent recorded actions.";
    if(!rows.length){host.textContent="No admin actions have been recorded yet.";return;}
    rows.forEach(item=>{
      const row=document.createElement("article");row.className="admin-audit-row";
      const summary=document.createElement("div");summary.className="admin-audit-summary";
      const title=document.createElement("strong");title.textContent=adminAuditLabel(item.action);
      const detail=document.createElement("small");
      const d=item.details||{};
      let extra="";
      if(item.action==="elo_adjusted")extra=(Number(d.delta)>0?"+":"")+String(d.delta||0)+" ELO · new rating "+String(d.new_elo??"—");
      else if(item.action==="player_banned")extra="48-hour ban · "+String(d.reason||"No reason supplied");
      else if(item.action==="staff_role_changed")extra=String(d.previous_role||"Player")+" → "+String(d.new_role||"Player");
      detail.textContent=String(item.actor_username||"Staff")+" · "+String(item.target_username||"Unknown player")+(extra?" · "+extra:"");
      const time=document.createElement("time");time.dateTime=item.created_at||"";time.textContent=item.created_at?new Date(item.created_at).toLocaleString():"";
      summary.append(title,detail);row.append(summary,time);host.append(row);
    });
  }
  function renderAdminUsers(){
    const host=$("adminUserList");if(!host)return;host.innerHTML="";
    const query=($("adminUserSearch").value||"").trim().toLowerCase();
    const rows=adminUserCache.filter(p=>(p.username||"").toLowerCase().includes(query));
    if(!rows.length){const empty=document.createElement("p");empty.className="muted small-text";empty.textContent="No matching players.";host.append(empty);return;}
    rows.forEach(p=>{
      const row=document.createElement("article");row.className="admin-user-row";
      const identity=document.createElement("div");identity.className="admin-user-identity";
      const avatar=document.createElement("div");avatar.className="avatar admin-user-avatar";
      if(p.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";avatar.append(img);}else avatar.textContent=(p.username||"?")[0].toUpperCase();
      const labels=document.createElement("div");labels.className="admin-user-labels";
      const name=document.createElement("strong");name.textContent=p.username||"Unknown player";
      const meta=document.createElement("small");meta.textContent=(p.elo||500)+" ELO · "+(p.role||"Player")+(p.banned?" · BANNED":"");
      labels.append(name,meta);identity.append(avatar,labels);
      const actions=document.createElement("div");actions.className="admin-user-actions";
      const plus=document.createElement("button");plus.type="button";plus.className="secondary";plus.textContent="+20 ELO";plus.onclick=()=>adjustAdminElo(p,20);
      const minus=document.createElement("button");minus.type="button";minus.className="secondary";minus.textContent="−20 ELO";minus.onclick=()=>adjustAdminElo(p,-20);
      actions.append(plus,minus);
      if(p.banned){
        const unban=document.createElement("button");unban.type="button";unban.className="secondary";unban.textContent="Unban";unban.onclick=()=>setAdminBan(p,false);actions.append(unban);
      }else{
        const ban=document.createElement("button");ban.type="button";ban.className="secondary admin-danger";ban.textContent="Ban";ban.onclick=()=>setAdminBan(p,true);actions.append(ban);
      }
      const staffBox=document.createElement("div");staffBox.className="admin-role-controls";
      const role=document.createElement("select");role.setAttribute("aria-label","Staff role for "+p.username);
      [["none","Player"],["operator","Operator"],["admin_management","Admin Management"],["admin","Admin"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;role.append(option);});
      role.value=p.role||"none";
      if(!adminCanManageRoles()||p.id===user.id){role.disabled=true;}
      if(currentStaffRole==="admin_management"){[...role.options].forEach(option=>{if(!["none","operator"].includes(option.value))option.disabled=true;});if(!["none","operator"].includes(role.value))role.disabled=true;}
      const saveRole=document.createElement("button");saveRole.type="button";saveRole.className="secondary";saveRole.textContent="Set rank";saveRole.disabled=role.disabled;saveRole.onclick=()=>setAdminRole(p,role.value);
      staffBox.append(role,saveRole);
      const history=document.createElement("button");history.type="button";history.className="text-button admin-history-button";history.textContent="View games";history.onclick=()=>loadAdminGames(p);
      const passwordButton=document.createElement("button");passwordButton.type="button";passwordButton.className="secondary";passwordButton.textContent="Set password";passwordButton.onclick=()=>{passwordEditor.hidden=!passwordEditor.hidden;if(!passwordEditor.hidden)passwordInput.focus();};
      const passwordEditor=document.createElement("form");passwordEditor.className="admin-password-editor";passwordEditor.hidden=true;
      const passwordInput=document.createElement("input");passwordInput.type="password";passwordInput.autocomplete="new-password";passwordInput.minLength=8;passwordInput.required=true;passwordInput.placeholder="New password (8+ characters)";passwordInput.setAttribute("aria-label","New password for "+p.username);
      const passwordConfirm=document.createElement("input");passwordConfirm.type="password";passwordConfirm.autocomplete="new-password";passwordConfirm.minLength=8;passwordConfirm.required=true;passwordConfirm.placeholder="Confirm new password";passwordConfirm.setAttribute("aria-label","Confirm new password for "+p.username);
      const passwordSave=document.createElement("button");passwordSave.type="submit";passwordSave.className="secondary admin-danger";passwordSave.textContent="Update password";
      passwordEditor.append(passwordInput,passwordConfirm,passwordSave);
      passwordEditor.addEventListener("submit",event=>{event.preventDefault();setAdminPassword(p,passwordInput,passwordConfirm,passwordSave);});
      const actionsWrap=document.createElement("div");actionsWrap.className="admin-row-footer";actionsWrap.append(staffBox,history);
      actions.append(passwordButton);
      if(currentStaffRole==="admin"&&p.id!==user.id&&p.role!=="admin"){
        const removeButton=document.createElement("button");removeButton.type="button";removeButton.className="secondary admin-danger";removeButton.textContent="Delete account";
        removeButton.setAttribute("aria-label","Permanently delete "+p.username+"'s account");
        removeButton.onclick=()=>deleteAdminPlayer(p,removeButton);
        actions.append(removeButton);
      }
      row.append(identity,actions,actionsWrap,passwordEditor);host.append(row);
    });
  }
  async function adjustAdminElo(p,delta){
    if(!window.confirm((delta>0?"Add":"Remove")+" 20 ELO "+(delta>0?"to ":"from ")+p.username+"?"))return;
    const {data,error}=await supabase.rpc("cz_admin_adjust_elo",{target_user:p.id,delta});
    if(error){adminStatus("ELO update failed: "+error.message);return;}
    p.elo=data.elo;adminStatus(p.username+" now has "+data.elo+" ELO.");renderAdminUsers();await Promise.all([loadAdminOverview(),loadAdminAudit()]);
  }
  async function setAdminBan(p,ban){
    const reason=ban?window.prompt("Reason for banning "+p.username+"?",""): "";
    if(ban&&reason===null)return;
    if(ban&&!reason.trim()){adminStatus("Please provide a ban reason.");return;}
    if(!window.confirm((ban?"Ban ":"Unban ")+p.username+"?"))return;
    const {error}=await supabase.rpc("cz_admin_set_ban",{target_user:p.id,should_ban:ban,ban_reason:reason||""});
    if(error){adminStatus("Ban action failed: "+error.message);return;}
    p.banned=ban;p.ban_reason=ban?reason:"";
    p.ban_expires_at=ban?new Date(Date.now()+48*60*60*1000).toISOString():null;
    $("adminBanCount").textContent=String(adminUserCache.filter(x=>x.banned).length);
    adminStatus(p.username+(ban?" has been banned for 48 hours and will be unbanned automatically.":" has been unbanned."));renderAdminUsers();await Promise.all([loadAdminOverview(),loadAdminAudit()]);
  }
  async function deleteAdminPlayer(p,button){
    if(currentStaffRole!=="admin"){adminStatus("Only a full Admin can delete player accounts.");return;}
    if(p.id===user.id||p.role==="admin"){adminStatus("For safety, you cannot delete your own account or another full Admin here.");return;}
    const typed=window.prompt("PERMANENTLY DELETE "+p.username+"? This removes their login, profile, friends, saved games, and staff/ban records. This cannot be undone.\n\nType the exact username to confirm:");
    if(typed!==p.username)return;
    button.disabled=true;button.textContent="DELETING…";
    try{
      const {data,error}=await supabase.functions.invoke("admin-delete-player",{body:{target_user:p.id,confirmation:p.username}});
      if(error){
        let detail=error.message||"The secure deletion service returned an error.";
        if(error.context&&typeof error.context.clone==="function"){
          const response=error.context.clone();
          const payload=await response.json().catch(()=>null);
          if(payload?.error||payload?.message)detail=payload.error||payload.message;
          else detail+=" (HTTP "+response.status+")";
        }
        throw new Error(detail);
      }
      if(data?.error)throw new Error(data.error);
      adminUserCache=adminUserCache.filter(x=>x.id!==p.id);
      $("adminUserCount").textContent=String(adminUserCache.length);
      $("adminBanCount").textContent=String(adminUserCache.filter(x=>x.banned).length);
      $("adminStaffCount").textContent=String(adminUserCache.filter(x=>staffRoles.includes(x.role)).length);
      adminStatus("Permanently deleted "+p.username+"'s account and ChessZone data.");
      renderAdminUsers();
    }catch(error){
      adminStatus("Account deletion failed: "+(error.message||"Could not reach admin-delete-player. Confirm it is deployed at Supabase > Edge Functions with that exact name. If deployed, check its Logs and CORS settings."));
      button.disabled=false;button.textContent="Delete account";
    }
  }
  async function setAdminPassword(p,passwordInput,passwordConfirm,button){
    const password=passwordInput.value;
    if(password.length<8){adminStatus("Passwords must be at least 8 characters.");passwordInput.focus();return;}
    if(password!==passwordConfirm.value){adminStatus("The password confirmation does not match.");passwordConfirm.focus();return;}
    if(p.id===user.id){adminStatus("Use your account settings to change your own password.");return;}
    if(!window.confirm("Set a new password for "+p.username+"? They will need to use the new password next time they log in."))return;
    button.disabled=true;button.textContent="UPDATING…";
    try{
      const {data,error}=await supabase.functions.invoke("admin-set-password",{body:{target_user:p.id,password}});
      if(error)throw new Error(error.message||"The secure password service returned an error.");
      if(data?.error)throw new Error(data.error);
      passwordInput.value="";passwordConfirm.value="";
      adminStatus("Password updated for "+p.username+".");
    }catch(error){
      adminStatus("Password update failed: "+(error.message||"Check that the admin-set-password Edge Function is deployed and configured."));
    }finally{button.disabled=false;button.textContent="Update password";}
  }
  async function setAdminRole(p,role){
    if(!window.confirm("Set "+p.username+"'s rank to "+(role==="none"?"Player":role.replaceAll("_"," "))+"?"))return;
    const {error}=await supabase.rpc("cz_admin_set_role",{target_user:p.id,new_role:role});
    if(error){adminStatus("Rank update failed: "+error.message);return;}
    p.role=role==="none"?null:role;$("adminStaffCount").textContent=String(adminUserCache.filter(x=>staffRoles.includes(x.role)).length);
    adminStatus(p.username+"'s rank was updated.");renderAdminUsers();await Promise.all([loadAdminOverview(),loadAdminAudit()]);
  }
  async function loadAdminGames(p){
    $("adminGameStatus").textContent="Loading saved games for "+p.username+"…";$("adminGameList").innerHTML="";
    const {data,error}=await supabase.rpc("cz_admin_list_games",{target_user:p.id});
    if(error){$("adminGameStatus").textContent="Could not load games: "+error.message;return;}
    const games=Array.isArray(data)?data:[];
    $("adminGameStatus").textContent=games.length+" saved games for "+p.username+".";
    games.forEach(g=>{
      const row=document.createElement("article");row.className="admin-game-row";
      const info=document.createElement("div");const title=document.createElement("strong");title.textContent=(g.white||g.username||"White")+" vs "+(g.black||g.opponent||"Black");
      const meta=document.createElement("small");meta.textContent=(g.game_kind||"game")+" · "+new Date(g.played_at).toLocaleString()+" · "+(g.result||"draw").toUpperCase();info.append(title,meta);
      const score=document.createElement("span");score.textContent=(g.you_score||"½")+"–"+(g.opponent_score||"½");row.append(info,score);
      if(g.pgn){const pgn=document.createElement("details");const summary=document.createElement("summary");summary.textContent="View PGN";const pre=document.createElement("pre");pre.textContent=g.pgn;pgn.append(summary,pre);row.append(pgn);}
      $("adminGameList").append(row);
    });
    if(!games.length)$("adminGameList").textContent="No saved games found. Match history setup may not have been run yet.";
  }
  $("adminRefreshButton").addEventListener("click",loadAdminPanel);
  $("adminAuditRefreshButton").addEventListener("click",loadAdminAudit);
  $("adminUserSearch").addEventListener("input",renderAdminUsers);
  $("adminGameSearchButton").addEventListener("click",()=>{
    const q=$("adminGameSearch").value.trim().toLowerCase();
    const p=adminUserCache.find(x=>(x.username||"").toLowerCase()===q);
    if(!p){$("adminGameStatus").textContent="Enter the exact username of a registered player.";return;}
    loadAdminGames(p);
  });

  function subscribeInvites(){
    if(!supabase||!user)return;
    // Only enter the exact game attached to this accepted invitation.
    // Never guess by opponent: several old invitations can exist between the same players.
    const joinCreatedGame=g=>{if(g?.id&&!roomId)enterOnlineGame(g.id,g.room_code||"Online game",g.white_id===user.id?"w":"b",g.time_control_seconds);};
    async function findAcceptedGame(inv,attempt=0){
      if(roomId||!inv||inv.status!=="accepted"||!inv.game_id)return;
      try{
        const{data,error}=await supabase.from("cz_games")
          .select("id,room_code,white_id,black_id,time_control_seconds")
          .eq("id",inv.game_id).maybeSingle();
        if(error)throw error;
        if(data){
          if(data.white_id!==user.id&&data.black_id!==user.id)return;
          joinCreatedGame(data);
          return;
        }
      }catch(error){console.warn("Could not load accepted invitation game:",error.message);}
      if(attempt<7)setTimeout(()=>findAcceptedGame(inv,attempt+1),700);
    }
    inviteChannel=supabase.channel("cz-invites-"+user.id)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"cz_invites",filter:"to_id=eq."+user.id},async payload=>{
        const inv=payload.new;if(inv.status!=="pending")return;if(czPrivacyPrefs.allow_game_invites===false){supabase.from("cz_invites").update({status:"declined"}).eq("id",inv.id).then(()=>{});return;}
        let profile=null;
        let profileResult=await supabase.from("cz_profiles").select("username,avatar_data,country_code,flair_code").eq("id",inv.from_id).maybeSingle();
        if(profileResult.error&&/avatar_data|column/i.test(profileResult.error.message)){
          profileResult=await supabase.from("cz_profiles").select("username").eq("id",inv.from_id).maybeSingle();
        }
        profile=profileResult.data||null;
        pendingInvite=inv;
        $("incomingName").textContent=profile?.username||"A friend";decoratePlayerName($("incomingName"),profile?.country_code,profile?.flair_code);
        paintAvatar("incomingAvatar",profile?.avatar_data||null,(profile?.username||"A")[0].toUpperCase());
        $("incomingColor").textContent="You will play "+(inv.to_color==="w"?"White":"Black");$("inviteToast").hidden=false;
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"cz_invites",filter:"from_id=eq."+user.id},payload=>{
        const inv=payload.new;if(inv.status==="accepted")findAcceptedGame(inv);
      })
      .subscribe();

    // Do not rely only on Realtime UPDATE events: if the invite channel
    // misses the accepted event, the sender would wait forever.
    if(invitePollTimer)clearInterval(invitePollTimer);
    invitePollTimer=setInterval(async()=>{
      if(!supabase||!user||roomId)return;
      try{
        const{data,error}=await supabase.from("cz_invites")
          .select("id,from_id,to_id,status,game_id,room_code")
          .eq("from_id",user.id).eq("status","accepted")
          .order("created_at",{ascending:false}).limit(5);
        if(error)throw error;
        for(const inv of (data||[])){
          await findAcceptedGame(inv);
          if(roomId)break;
        }
      }catch(error){console.warn("Invitation backup check:",error.message);}
    },1500);
  }
  async function sendInvite(){const button=$("sendInvite"),status=$("onlineMessage");if(!supabase){status.textContent="ChessZone is not connected yet. Wait for Connected, then try again.";return;}const target=$("inviteUsername").value.trim();if(!isSafeUsername(target)){status.textContent="Enter a valid ChessZone username (3–18 letters, numbers or underscores).";$("inviteUsername").focus();return;}button.disabled=true;button.textContent="SENDING…";status.textContent="Finding "+target+"…";try{const{data:authData,error:authError}=await supabase.auth.getUser();if(authError)throw authError;const sender=authData?.user;if(!sender||sender.is_anonymous)throw new Error("Sign in to a full ChessZone account before sending a challenge.");user=sender;const{data:friend,error:findErr}=await supabase.from("cz_profiles").select("id,username,allow_game_invites").ilike("username",target).maybeSingle();if(findErr)throw new Error("Username lookup failed: "+findErr.message);if(!friend)throw new Error("Player not found. They must open ChessZone and create a username first.");if(friend.id===sender.id)throw new Error("You are currently signed in as "+(username||"this account")+". Switch to the other ChessZone account before challenging "+friend.username+".");if(friend.allow_game_invites===false)throw new Error(friend.username+" is not accepting game invites.");const choice=$("inviteColor").value;const color=choice==="random"?(Math.random()<.5?"w":"b"):choice;let customFen=null;if(customPositionEnabled||customPositionReady){try{customFen=parseCustomPosition(customPositionFen()).fen();}catch(positionError){throw new Error("Custom position is invalid: "+positionError.message);}}const invitePayload={from_id:sender.id,to_id:friend.id,from_color:color,to_color:color==="w"?"b":"w",status:"pending",time_control_seconds:selectedTimeSeconds()};if(customFen)invitePayload.custom_fen=customFen;const{error}=await supabase.from("cz_invites").insert(invitePayload);if(error)throw new Error("Invite could not be sent: "+error.message);status.textContent="Challenge sent to "+friend.username+". Waiting for them to respond…";}catch(error){console.error("Send friend invite:",error);status.textContent=error.message||"Invite failed. Check your connection and Supabase invite setup.";}finally{button.disabled=false;button.textContent="Send challenge";}}
  $("sendInvite").onclick=sendInvite;
  async function declineInvite(){if(!pendingInvite)return;await supabase.from("cz_invites").update({status:"declined"}).eq("id",pendingInvite.id);$("inviteToast").hidden=true;pendingInvite=null;}
  async function acceptInvite(){
    if(!pendingInvite||!supabase||!user)return;
    const invite=pendingInvite;
    $("acceptInvite").disabled=true;
    $("incomingColor").textContent="Checking invitation…";
    try{
      // Re-check the authenticated account and invitation row. Realtime can
      // deliver a notification that is stale by the time the player clicks.
      const{data:authData,error:authError}=await supabase.auth.getUser();
      if(authError)throw authError;
      const activeUser=authData?.user;
      if(!activeUser)throw new Error("Your sign-in has expired. Sign in again to accept this challenge.");
      if(activeUser.id!==user.id){
        user=activeUser;
        throw new Error("Your signed-in account changed. Refresh ChessZone to load invitations for this account.");
      }
      let{data:currentInvite,error:lookupError}=await supabase.from("cz_invites")
        .select("id,from_id,to_id,status,custom_fen")
        .eq("id",invite.id).eq("to_id",activeUser.id).maybeSingle();
      if(lookupError)throw new Error("Could not verify this invitation: "+lookupError.message);
      // A Realtime INSERT can arrive late or the browser can retain an old
      // notification ID. Recover the newest still-pending challenge from the
      // same sender to this account rather than rejecting a valid challenge.
      if(!currentInvite&&invite.from_id){
        const fallback=await supabase.from("cz_invites")
          .select("id,from_id,to_id,status,custom_fen")
          .eq("from_id",invite.from_id).eq("to_id",activeUser.id).eq("status","pending")
          .order("created_at",{ascending:false}).limit(1).maybeSingle();
        if(fallback.error)throw new Error("Could not refresh this invitation: "+fallback.error.message);
        currentInvite=fallback.data;
      }
      if(!currentInvite){
        pendingInvite=null;$("inviteToast").hidden=true;
        throw new Error("This challenge is no longer pending. Ask the sender to send a new challenge.");
      }
      if(currentInvite.status!=="pending"){
        pendingInvite=null;$("inviteToast").hidden=true;
        throw new Error(currentInvite.status==="accepted"?"This invitation has already been accepted.":"This invitation is no longer pending.");
      }
      $("incomingColor").textContent="Accepting invitation and opening the game…";
      const{data,error}=await supabase.rpc("cz_accept_invite",{invite_id:currentInvite.id});
      if(error)throw error;
      const result=Array.isArray(data)?data[0]:data;
      const gameId=result?.game_id||result?.id;
      if(!gameId)throw new Error("The server accepted the invitation but did not return a game ID. Please check the Supabase cz_accept_invite function.");
      $("inviteToast").hidden=true;pendingInvite=null;
      navigate("play");
      await enterOnlineGame(gameId,result.room_code||"Online game",result.player_color||result.color,result.time_control_seconds);
    }catch(error){
      console.error("Accept invitation failed:",error);
      $("incomingColor").textContent="Could not open game: "+(error.message||"Unknown error");
      msg("Could not accept invitation: "+(error.message||"Unknown error"));
    }finally{$("acceptInvite").disabled=false;}
  }
  $("declineInvite").onclick=declineInvite;$("dismissInvite").onclick=()=>{$("inviteToast").hidden=true;};$("acceptInvite").onclick=acceptInvite;
  
function startOnlineClockIfNeeded(){if(onlineClockStarted||mode!=="online"||!onlineInitialFen||game.fen()===onlineInitialFen)return;onlineClockStarted=true;startClock(onlineTimeSeconds);}

function onlineFenEquivalent(a,b){const x=String(a||"").split(/\s+/),y=String(b||"").split(/\s+/);return x.length>=6&&y.length>=6&&[0,1,3,4,5].every(i=>x[i]===y[i]);}

async function restoreOnlineMoveHistory(saved, id) {
  // FEN alone restores a board but loses its move list. Rebuild from the
  // original FEN stored in the PGN header, then replay every persisted ply.
  const relay=await supabase.from("cz_game_moves").select("uci,ply").eq("game_id",id).order("ply",{ascending:true});
  if(relay.error)console.warn("Online move-history relay unavailable:",relay.error.message);
  const rows=Array.isArray(relay.data)?relay.data:[];
  if(rows.length){
    let startFen=null;
    const pgn=String(saved.pgn||"");
    const fenHeader=pgn.match(/^\[FEN\s+"([^"]+)"\]/m);
    if(fenHeader)startFen=fenHeader[1];
    let rebuilt;
    try{rebuilt=startFen?new Chess(startFen):new Chess();}
    catch(error){console.warn("Could not load the original game position:",error.message);return false;}
    for(let i=0;i<rows.length;i++){
      const row=rows[i],uci=String(row.uci||"");
      if(Number(row.ply)!==i+1||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)){
        console.warn("Invalid or out-of-order online relay at ply",row.ply);return false;
      }
      const move=rebuilt.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});
      if(!move){console.warn("Illegal move in online relay at ply",row.ply);return false;}
    }
    // Legacy clients stripped castling rights when loading FENs. Preserve the
    // original PGN position and tolerate only that castling-field mismatch.
    if(!onlineFenEquivalent(rebuilt.fen(),saved.fen)){console.warn("Replayed move log does not match the saved board position.");return false;}
    game=rebuilt;return true;
  }
  if(saved.pgn&&String(saved.pgn).trim()){
    const fromPgn=new Chess();
    try{fromPgn.load_pgn(saved.pgn);if(onlineFenEquivalent(fromPgn.fen(),saved.fen)){game=fromPgn;return true;}}
    catch(error){console.warn("Saved PGN could not be replayed:",error.message);}
  }
  try{game=new Chess(saved.fen);return true;}
  catch(_){try{game=parseCustomPosition(saved.fen);return true;}
    catch(error){console.warn("Could not restore online position:",error.message);return false;}}
}

async function enterOnlineGame(id, code, color, invitedTimeControlSeconds=null) {
  if(!id||!supabase||!user)return;
  gameStarted=true;
  $("ccGameInfo").hidden=false;
  $("gameToolsPanel").hidden=false;
  $("resignBtn").hidden=false;$("drawOfferBtn").hidden=false;$("drawOfferBtn").disabled=false;$("drawOfferBtn").textContent="Offer draw";
  onlineReady=false;resultDismissed=false;movePending=false;onlineDrawAgreed=false;drawOfferBy=null;
  if(onlinePollTimer){clearInterval(onlinePollTimer);onlinePollTimer=null;}lastOnlineFen=null;
  ratedResultApplied=true;stopClock();onlineClockStarted=false;onlineInitialFen=null;lastAppliedPly=0;onlinePollBusy=false;onlineSyncEpoch++;
  boardArrows=[];
  selected = null;
  legalTargets = [];
  roomId = id;
  mode = "online";
  updateDrawOfferUI();

  // Try to load the room row, but do not leave the board permanently locked
  // if the optional SELECT is slow or blocked by row-level security. Both entry
  // paths already know the player's colour (RPC for accepter; room row for sender).
  let roomResult=null;
  let roomLoadTimedOut=false;
  try{
    roomResult=await Promise.race([
      supabase.from("cz_games").select("*").eq("id",id).maybeSingle(),
      new Promise(resolve=>setTimeout(()=>{roomLoadTimedOut=true;resolve({data:null,error:new Error("Room lookup timed out")});},6500))
    ]);
  }catch(loadError){roomResult={data:null,error:loadError};}
  if (roomId!==id||mode!=="online")return;
  let data=roomResult?.data;
  const requestedColor=(color==="w"||color==="b")?color:null;
  if(!data){
    if(!requestedColor){
      roomId=null;onlineReady=false;
      msg("ChessZone could not load this room or confirm your colour. Please send a new invitation.");
      return;
    }
    const fallbackFen=new Chess().fen();
    data={
      id,room_code:code,
      white_id:requestedColor==="w"?user.id:"waiting-for-white",
      black_id:requestedColor==="b"?user.id:"waiting-for-black",
      fen:fallbackFen,
      time_control_seconds:invitedTimeControlSeconds??600
    };
    console.warn("Using invitation room fallback:",roomResult?.error?.message||"No room data",roomLoadTimedOut?"(timeout)":"");
    $("onlineMessage").textContent="Room opened. Connecting live sync…";
  }

  // Verify colour from the room row when available; otherwise use the
  // colour supplied by the accepted invitation.
  if (data.white_id === user.id) onlineColor = "w";
  else if (data.black_id === user.id) onlineColor = "b";
  else if (requestedColor) onlineColor=requestedColor;
  else {
    roomId=null;onlineReady=false;
    msg("Your account is not a player in this game.");
    return;
  }

  // Explicitly expose the match navigation as soon as the online player is
  // verified. The UI must not wait for a polling watcher to reveal its tabs.
  const matchTabs=$("czMatchTabs"),chatTab=$("czChatTab");
  if(matchTabs)matchTabs.hidden=false;
  if(chatTab)chatTab.hidden=false;
  // Start chat as soon as this player is verified in the room. Do not rely
  // solely on the background UI watcher to establish the first connection.
  czChatAttach(String(id));
  czSetMatchTab("history");

  game.reset();
  if (data.fen && !(function(){try{game=new Chess(data.fen);return true;}catch(_){try{game=parseCustomPosition(data.fen);return true;}catch(error){console.warn("Saved position load failed:",error.message);return false;}}})()) {
    msg("The saved chess position could not be loaded.");
    return;
  }
  // Rebuild move history at entry: FEN alone only stores the current position.
  if(data.fen){
    const restored=await restoreOnlineMoveHistory(data,id);
    if(!restored){
      console.warn("Online history could not be rebuilt on entry; keep the saved board position.");
      try{game=parseCustomPosition(data.fen);}catch(error){console.error("Saved board position could not be restored:",error);}
    }
  }
  // Set the parity before enabling input. Otherwise Black can briefly see
  // lastAppliedPly=0 after joining a game where White has already moved.
  lastAppliedPly=Math.max(lastAppliedPly,onlinePlyFromFen(game.fen()));

  flipped = onlineColor === "b";
  lastOnlineFen = data.fen || game.fen();
  onlineInitialFen = game.fen();
  onlineTimeSeconds=Math.max(0,Math.min(7200,Number(data.time_control_seconds??600)||0));
  clockEnabled = onlineTimeSeconds>0; clockExpired = false; clockMs = {w:onlineTimeSeconds*1000,b:onlineTimeSeconds*1000}; clockLast = 0; paintClocks();
  // Do not allow moves until the Realtime channel has actually subscribed.

  $("opponentName").textContent = "Online opponent";
  $("opponentInfo").textContent = "Online match";
  $("gameModeCard").hidden = true;
  const opponentId = onlineColor === "w" ? data.black_id : data.white_id;
  paintAvatar("opponentBoardAvatar",null,"♚");
  // Load the opponent's display name in the background. Never block game entry
  // on an optional profile/avatar request.
  if (opponentId) {
    supabase.from("cz_profiles").select("username,avatar_data,country_code,flair_code").eq("id", opponentId).maybeSingle()
      .then(async opponentProfileResult => {
        if(opponentProfileResult.error)opponentProfileResult=await supabase.from("cz_profiles").select("username").eq("id", opponentId).maybeSingle();
        if(roomId!==id||mode!=="online")return;
        const opponentProfile=opponentProfileResult.data;
        if(opponentProfile?.username){
          $("opponentName").textContent=opponentProfile.username;decoratePlayerName($("opponentName"),opponentProfile.country_code,opponentProfile.flair_code);
          $("matchIntroTitle").textContent=username+" vs "+opponentProfile.username;
          const opponentBadges=await loadPlayerBadgeData(opponentId,null);
          if(roomId===id&&mode==="online"&&opponentBadges[0])appendRankBadge($("opponentName"),opponentBadges[0].staff_role);
        }
        if(opponentProfile?.avatar_data)paintAvatar("opponentBoardAvatar",opponentProfile.avatar_data,(opponentProfile.username||"O")[0].toUpperCase());
      }).catch(error=>console.warn("Opponent profile lookup:",error.message));
  }
  $("myBoardInfo").textContent =
    onlineColor === "w" ? "White pieces" : "Black pieces";
  $("matchIntroTitle").textContent = username + " vs " + $("opponentName").textContent;
  $("matchIntro").hidden = false;
  clearTimeout(window.czMatchIntroTimer);
  window.czMatchIntroTimer = setTimeout(() => { $("matchIntro").hidden = true; }, 2600);
  $("leaveGame").hidden = false;
  $("gameModeCard").hidden = true;
  

  refreshBoard();

  // This room is ready once the authenticated player and exact game row are loaded.
  // Moves are relayed through an ordered Postgres move log; Realtime subscription
  // timing is deliberately not part of the game's ability to start or move.
  onlineReady = true;
  $("onlineMessage").textContent = "Connected to game data. Move relay is active.";
  if(gameChannel){supabase.removeChannel(gameChannel);gameChannel=null;}

  const pollGameMoves = async () => {
    if(mode!=="online"||roomId!==id||!supabase||onlinePollBusy||movePending)return;
    onlinePollBusy=true;
    const syncEpoch=onlineSyncEpoch;
    try {
      const result=await supabase.from("cz_games")
        .select("fen,pgn,current_turn,status,updated_at").eq("id",id).maybeSingle();
      if(result.error)throw result.error;
      if(syncEpoch!==onlineSyncEpoch||movePending||roomId!==id||mode!=="online")return;
      const saved=result.data;
      if(saved?.status==="draw"){onlineDrawAgreed=true;stopClock();refreshBoard();$("onlineMessage").textContent="Both players agreed to a draw.";return;}
      if(saved?.status==="resigned_white"||saved?.status==="resigned_black"){
        const resignedColor=saved.status==="resigned_white"?"w":"b",winnerColor=resignedColor==="w"?"b":"w";
        const resignedName=resignedColor===onlineColor?(username||"You"):$("opponentName").textContent;
        const winnerName=winnerColor===onlineColor?"You":$("opponentName").textContent;
        resignation={resigned:resignedName,winner:winnerName,online:true,winnerColor};
        stopClock();refreshBoard();$("onlineMessage").textContent="The online game ended by resignation.";return;
      }
      if(!saved?.fen||saved.status!=="playing")return;
      const moveLog=await supabase.from("cz_game_moves").select("ply").eq("game_id",id).order("ply",{ascending:false}).limit(1);
      if(moveLog.error)throw moveLog.error;
      lastAppliedPly=Math.max(Number(moveLog.data?.[0]?.ply)||0,onlinePlyFromFen(saved.fen));
      const offer=await supabase.from("cz_game_draw_offers").select("offered_by").eq("game_id",id).maybeSingle();
      if(!offer.error){drawOfferBy=offer.data?.offered_by||null;updateDrawOfferUI();}
      const loggedPly=Number(moveLog.data?.[0]?.ply)||0;
      const historyNeedsRestore=!onlineFenEquivalent(saved.fen,game.fen())||game.history().length<loggedPly;
      if(historyNeedsRestore){
        if(!await restoreOnlineMoveHistory(saved,id))throw new Error("Server returned an invalid chess position or move history.");
        lastOnlineFen=saved.fen;selected=null;legalTargets=[];boardArrows=[];
        startOnlineClockIfNeeded();refreshBoard();
        $("onlineMessage").textContent=game.turn()===onlineColor?"Opponent move received. Your turn. Board synchronized.":"Board synchronized. Waiting for opponent move.";
      } else {
        lastOnlineFen=saved.fen;
        if(!$("onlineMessage").textContent.startsWith("Move saved"))$("onlineMessage").textContent="Connected. Board is synchronized.";
      }
    } catch(error) {
      console.warn("ChessZone authoritative board sync:",error.message);
      $("onlineMessage").textContent="Connection interrupted. Retrying board sync…";
    } finally { onlinePollBusy=false; }
  };
  pollGameMoves();
  onlinePollTimer=setInterval(pollGameMoves,650);
}

  
async function sendOnlineMove() {
  if(!supabase||!roomId||!user||!onlineColor||!onlineReady){
    msg("The online room is not ready yet.");game.undo();refreshBoard();return;
  }
  movePending=true;
  onlineSyncEpoch++;
  const history=game.history({verbose:true}),lastMove=history[history.length-1];
  if(!lastMove){movePending=false;return;}
  const moveFen=game.fen();
  const expectedFen=lastOnlineFen;
  const uci=lastMove.from+lastMove.to+(lastMove.promotion||"");
  $("onlineMessage").textContent="Submitting "+lastMove.san+" to the game server…";
  try{
    if(!expectedFen)throw new Error("Missing previous position; reconnect before moving.");
    const saved=await supabase.rpc("cz_relay_move",{
      game_id:roomId,
      expected_fen:expectedFen,
      move_uci:uci,
      move_san:lastMove.san,
      new_fen:moveFen,
      new_pgn:game.pgn(),
      next_turn:game.turn()
    });
    if(saved.error)throw saved.error;
    const payload=Array.isArray(saved.data)?saved.data[0]:saved.data;
    const ply=Number(payload?.ply);
    if(!Number.isInteger(ply))throw new Error("Server saved the move but returned no move number.");
    lastAppliedPly=Math.max(lastAppliedPly,ply);
    lastOnlineFen=moveFen;
    startOnlineClockIfNeeded();
    $("onlineMessage").textContent="Move saved. Your opponent's board will receive it automatically.";
  }catch(error){
    console.error("ChessZone move submit:",error);
    let reconciled=false;
    try{
      const latest=await supabase.from("cz_games").select("fen,pgn,status").eq("id",roomId).maybeSingle();
      if(!latest.error&&latest.data?.fen){
        reconciled=await restoreOnlineMoveHistory(latest.data,roomId);
        if(!reconciled){try{game=new Chess(latest.data.fen);reconciled=true;}catch(_){try{game=parseCustomPosition(latest.data.fen);reconciled=true;}catch(__){}}}
        if(reconciled){const log=await supabase.from("cz_game_moves").select("ply").eq("game_id",roomId).order("ply",{ascending:false}).limit(1);lastAppliedPly=Math.max(Number(log.data?.[0]?.ply)||0,onlinePlyFromFen(latest.data.fen));lastOnlineFen=latest.data.fen;selected=null;legalTargets=[];refreshBoard();}
      }
    }catch(syncError){console.warn("Move recovery sync:",syncError.message);}
    if(!reconciled){game.undo();lastOnlineFen=game.fen();refreshBoard();}
    msg(reconciled?"Move status recovered from the game server.":"Move rejected by the server: "+(error.message||"Please reconnect."));
    $("onlineMessage").textContent=reconciled?"Board recovered from the saved game.":"Move rejected. The board was restored.";
  }finally{movePending=false;}
}

  $("declineDrawBtn")?.addEventListener("click",async()=>{
    if(mode!=="online"||!roomId||!user||!drawOfferBy||drawOfferBy===user.id)return;
    const button=$("declineDrawBtn");button.disabled=true;
    try{const response=await supabase.rpc("cz_decline_draw",{game_id:roomId});if(response.error)throw response.error;drawOfferBy=null;updateDrawOfferUI();$("onlineMessage").textContent="You declined the draw offer. The game continues.";}
    catch(error){msg("Could not decline the draw: "+(error.message||"Try again."));}
    finally{button.disabled=false;updateDrawOfferUI();}
  });
  $("acceptDrawBtn")?.addEventListener("click",()=>{$("drawOfferBtn").click();});
  $("drawOfferBtn").onclick=async()=>{
    if(mode!=="online"||!roomId||!user||!onlineColor||!onlineReady||onlineDrawAgreed||game.game_over()||resignation){msg("Draw offers are available during an active online game.");return;}
    const button=$("drawOfferBtn");button.disabled=true;
    try{
      const response=await supabase.rpc("cz_offer_draw",{game_id:roomId});
      if(response.error)throw response.error;
      const result=Array.isArray(response.data)?response.data[0]:response.data;
      if(result?.status==="draw"){onlineDrawAgreed=true;drawOfferBy=null;updateDrawOfferUI();stopClock();refreshBoard();$("onlineMessage").textContent="Both players agreed to a draw. The result has been recorded.";}
       else{drawOfferBy=user.id;updateDrawOfferUI();$("onlineMessage").textContent="Draw offered. Your opponent must accept or decline."; }
    }catch(error){msg("Could not send or accept the draw: "+(error.message||"Try again."));}
    finally{button.disabled=false;updateDrawOfferUI();}
  };
  $("leaveGame").onclick=async()=>{
    if(mode==="online"&&roomId&&user&&!resignation&&!game.game_over()){
      if(!window.confirm("Leaving this online game counts as resigning. Your opponent will win. Leave?"))return;
      const button=$("leaveGame");button.disabled=true;
      try{
        const saved=await supabase.rpc("cz_resign_game",{game_id:roomId});
        if(saved.error)throw saved.error;
        stopClock();resetOnlineConnection();prepareGameLobby();
        msg("You left the online game. Your opponent has been awarded the win.");
      }catch(error){
        msg("Could not leave the online game: "+error.message+". Your opponent has not been awarded the win.");
      }finally{button.disabled=false;}
      return;
    }
    stopClock();resetOnlineConnection();prepareGameLobby();msg("You left the online game.");
  };
  $("timeControl").addEventListener("change",()=>{if(mode==="online"&&roomId){msg("Time control is locked once an online match starts.");$("timeControl").value=String(onlineTimeSeconds);return;}const seconds=selectedTimeSeconds();document.querySelectorAll(".cc-time-tile").forEach(tile=>tile.classList.toggle("selected",Number(tile.dataset.seconds)===seconds));if(mode==="computer"||mode==="local")startClock(seconds);});
  $("eloRating").textContent=playerElo;
  // Progressive 100-lesson chess course. Each lesson unlocks the next and is saved locally.
  const courseChapters=[
    ["Fundamentals",[
      ["The goal of chess","The goal is to checkmate the enemy king: attack it so it cannot escape, block or capture the attacking piece."],
      ["The board","A chessboard has 64 squares in an 8 by 8 grid. Set it so the bottom-right square from each player's view is light."],
      ["Setting up","The back rank starts rook, knight, bishop, queen, king, bishop, knight, rook. Queens begin on their own colour."],
      ["The pawn","Pawns move forward one square, capture one square diagonally and may move two squares on their first move."],
      ["The knight","Knights move in an L shape: two squares in one direction and one sideways. They are the only pieces that jump."],
      ["The bishop","Bishops move diagonally any distance, but cannot jump over pieces. Each bishop stays on one colour of square."],
      ["The rook","Rooks move horizontally or vertically any distance. Open files and ranks make them especially powerful."],
      ["The queen","The queen combines rook and bishop movement. Keep her safe: she is powerful but can be chased by smaller pieces."],
      ["The king","The king moves one square in any direction. It may never move onto a square attacked by an enemy piece."],
      ["Check and checkmate","Check means the king is attacked. You must answer check immediately. Checkmate means there is no legal answer."]
    ]],
    ["Special rules",[
      ["Castling","Castling moves the king two squares toward a rook, then places that rook beside it. Neither piece may have moved before."],
      ["When castling is forbidden","You cannot castle out of check, through an attacked square, into check, or if squares between king and rook are occupied."],
      ["En passant","If an enemy pawn advances two squares beside your pawn, you may capture it as if it moved one square. Do it immediately."],
      ["Promotion","A pawn reaching the last rank must promote, usually to a queen. Sometimes a knight promotion is the strongest move."],
      ["Stalemate","Stalemate is a draw: the player to move has no legal move but is not in check."],
      ["Insufficient material","Some positions cannot produce checkmate, such as king versus king. These are drawn."],
      ["Threefold repetition","If the same position with the same player to move and the same rights occurs three times, a draw may be claimed."],
      ["The fifty-move rule","A player may claim a draw after 50 moves by each side without a pawn move or capture."],
      ["Touch-move","In over-the-board play, touching your own piece generally means you must move it if legal; touching an opponent's means capture it if possible."],
      ["Notation basics","Algebraic notation names the destination square and piece. N is knight, B bishop, R rook, Q queen and K king."]
    ]],
    ["Opening principles",[
      ["Fight for the centre","The central squares e4, d4, e5 and d5 influence movement across the board. Control them with pawns and pieces."],
      ["Develop your knights","Bring knights toward the centre early. Central knights usually control more useful squares than edge knights."],
      ["Develop your bishops","Bring bishops to active diagonals where they influence the centre or target weaknesses."],
      ["Castle early","Castling usually protects the king and connects the rooks. Do it when safe and useful, not automatically."],
      ["Do not move the same piece repeatedly","Repeated moves lose time. Develop new pieces unless a concrete tactic or threat justifies a second move."],
      ["Do not bring the queen out too early","An early queen can become a target for developing pieces. Bring her out when the position supports it."],
      ["Connect your rooks","Develop both knights and bishops, then castle so your rooks can support open files."],
      ["Create a pawn centre","Central pawns claim space, but they also need support. Avoid pushing them so far that they become targets."],
      ["Understand tempo","A tempo is one move of time. A move that develops with an attack can gain a tempo."],
      ["Know your opening plan","Learn the ideas behind an opening: pawn structure, piece squares and typical plans matter more than memorising moves."]
    ]],
    ["Tactical patterns",[
      ["What is a fork?","A fork attacks two or more enemy targets at once. The opponent may save only one of them."],
      ["Knight forks","Knights are excellent fork pieces because their attacks cannot be blocked. Look for checks that also attack a queen or rook."],
      ["What is a pin?","A pin restricts a piece because moving it would expose a more valuable piece or the king behind it."],
      ["Absolute and relative pins","An absolute pin exposes the king, so the pinned piece cannot legally move. A relative pin exposes a queen or rook."],
      ["What is a skewer?","A skewer attacks a valuable piece first. When it moves, a less valuable piece behind it can be captured."],
      ["Discovered attack","Move one piece to uncover an attack from a piece behind it. The moving piece may create a second threat."],
      ["Double check","A double check attacks the king with two pieces at once. The king must move; blocking or capturing one attacker is not enough."],
      ["Remove the defender","Capture or distract the piece guarding an important square or target, then take what it protected."],
      ["Deflection","Force a defender away from the square or piece it must protect. A sacrifice can make the deflection possible."],
      ["Intermezzo","An in-between move is a forcing check or threat played before an expected recapture, changing the order of exchanges."]
    ]],
    ["Calculation",[
      ["Checks first","When calculating, list every sensible check first. Checks are forcing and can sharply limit the opponent's replies."],
      ["Captures next","Then examine captures. Ask whether the capture wins material, improves your position or creates a dangerous threat."],
      ["Threats","Look for direct threats such as mate, a queen attack or a passed pawn. A threat can force the opponent to respond."],
      ["Candidate moves","Choose two or three plausible moves before calculating. This keeps your thinking organised and reduces random guessing."],
      ["Calculate forcing lines","Follow checks, captures and direct threats until the position becomes quiet. Do not stop at the first attractive move."],
      ["Check the whole line","At the end of each variation, make sure every piece is safe and the final position still meets your goal."],
      ["Assume the best defence","Your opponent will usually choose the strongest reply. Test your idea against their best defence, not the move you hope for."],
      ["Compare the final positions","After a line ends, compare king safety, material, piece activity and pawn structure before choosing."],
      ["Avoid hope chess","Do not make a move just because you expect an opponent to miss an obvious reply. Check what happens if they find it."],
      ["Blunder check","Before moving, ask: what does my opponent attack, and what becomes undefended after my move?" ],
      ["Use a consistent routine","Scan checks, captures and threats for both sides. A repeatable routine catches many one-move blunders."]
    ]],
    ["Strategy and pawn play",[
      ["Good and bad bishops","A bishop blocked by its own pawns may be bad. A bishop with open diagonals and targets is usually active."],
      ["Open files","An open file has no pawns. Rooks often belong on open files to pressure targets and invade."],
      ["Outposts","A strong outpost is a square, often in enemy territory, where a piece cannot be chased by pawns and is supported by your pawns."],
      ["Weak squares","A square that cannot be defended by a pawn can become a permanent home for an enemy knight or bishop."],
      ["Doubled pawns","Doubled pawns are two same-colour pawns on one file. They may be weak, but can also open files and control squares."],
      ["Isolated pawns","An isolated pawn has no friendly pawns on neighbouring files. It may be hard to defend, especially in an endgame."],
      ["Passed pawns","A passed pawn has no enemy pawn able to stop it on its file or adjacent files. Advance it with support."],
      ["Pawn chains","In a pawn chain, pawns protect one another. Attack the base of the chain to undermine its structure."],
      ["Space advantage","More space gives pieces room to manoeuvre. Use it to improve pieces, but do not overextend pawns."],
      ["Improve your worst piece","If there is no tactic, find your least active piece and move it toward a better square."]
    ]],
    ["King safety and attack",[
      ["King shelter","Pawns in front of a castled king provide shelter. Unnecessary pawn moves can create holes and open lines."],
      ["Open lines near the king","When files or diagonals open near a king, attackers can enter. Keep track of checks and mating threats."],
      ["Bring attackers","A kingside attack usually needs several pieces. Move more pieces toward the target before sacrificing."],
      ["Remove a key defender","A defender guarding several squares may be overloaded. Trade or distract it to weaken the king."],
      ["Sacrifices need proof","A sacrifice gives material for activity or attack. Calculate concrete checks and threats before giving material away."],
      ["Back-rank weakness","A king trapped behind its own pawns can be vulnerable to a rook or queen on the back rank."],
      ["Escape squares","When attacking, count the king's escape squares. A check is not mate if the king can safely run away."],
      ["Defend calmly","When under attack, look for exchanges, a safe king move, a blocking move or a counter-threat."],
      ["Trade attacking pieces","If you are defending, exchanging the opponent's most dangerous attacker can reduce the pressure."],
      ["Recognise mating nets","A mating net is a pattern where escape squares are controlled and checking pieces cooperate to trap the king."]
    ]],
    ["Endgame basics",[
      ["Activate the king","When queens are off the board and the king is safe, bring your king toward the centre and the important pawns."],
      ["Rook behind passed pawns","A rook is often strongest behind a passed pawn, whether the pawn is yours or your opponent's."],
      ["The opposition","In king-and-pawn endings, opposition helps one king force the other away from key squares."],
      ["Square of the pawn","Use the square rule to see whether a king can catch a passed pawn without help from its own king."],
      ["Create a passed pawn","A pawn majority can sometimes create a passed pawn by advancing and exchanging pawns carefully."],
      ["Rook activity","Active rook play is often more important than grabbing a pawn. Keep the rook mobile and give checks from behind."],
      ["Bishop versus knight","Bishops work well in open positions; knights can be strong in closed positions with fixed pawns."],
      ["Wrong-coloured rook pawn","A rook pawn may fail to promote if the defending king reaches the promotion corner and your bishop controls the other colour."],
      ["Opposition and key squares","In king-and-pawn endings, calculate whether your king can reach the key squares in front of the pawn."],
      ["Do not rush exchanges","Before trading into an endgame, check whether the resulting king-and-pawn or minor-piece ending is favourable."]
    ]],
    ["Practical improvement",[
      ["Review your games","After each game, identify the first serious mistake and ask what you missed. One useful lesson beats memorising the result."],
      ["Solve puzzles slowly","Try to calculate the full line before moving. Guessing teaches less than finding the reason a move works."],
      ["Use a blunder check","Before every move, ask what your opponent can capture or threaten immediately."],
      ["Manage your clock","Spend time on critical positions, but do not use several minutes on routine recaptures."],
      ["Play longer games","Longer time controls give you room to practise calculation and decision-making."],
      ["Learn from losses","A loss is useful when you can name the mistake and choose a better method for next time."],
      ["Build a simple opening repertoire","Choose a dependable first move for White and one response to 1.e4 and 1.d4 as Black."],
      ["Practise basic mates","Know how to checkmate with king and queen, king and rook, and two rooks against a lone king."],
      ["Stay focused after blunders","After a mistake, look for the best practical defence. Do not give up material without checking the position."],
      ["Make a training plan","Mix tactics, game review, endgames and serious games. Short, regular practice is more effective than occasional cramming."]
    ]],
    ["Advanced plans",[
      ["Prophylaxis","Prophylaxis means preventing your opponent's plan before it becomes dangerous. Ask what they want to do next."],
      ["The initiative","The initiative belongs to the player making threats and forcing replies. Use it to improve your pieces and keep pressure."],
      ["Piece coordination","Pieces are strongest when they support one another. Coordinate attacks on the same target instead of acting alone."],
      ["Colour complexes","A colour complex is a group of light or dark squares that become weak. Trade the opponent's bishop that guards those squares."],
      ["Exchange sacrifice","An exchange sacrifice gives a rook for a minor piece to gain activity, a strong attack or lasting positional control."],
      ["Opposite-coloured bishops","Opposite-coloured bishops can increase drawing chances in endings, but they can make attacks on the king more dangerous."],
      ["Good exchanges","An exchange is good when the resulting position improves your pawn structure, removes a key defender or favours your pieces."],
      ["Blockade","A blockade places a piece in front of an enemy passed pawn so it cannot advance. Knights are often excellent blockaders."],
      ["Transformation of the position","A strong player changes plans when the pawn structure or piece placement changes. Re-evaluate after every major exchange."],
      ["Choose a practical plan","Combine king safety, material, activity, pawn structure and the clock. Pick a plan you can explain and calculate."]
    ]]
  ];
  const courseLessons=courseChapters.flatMap((chapter,chapterIndex)=>chapter[1].map((lesson,lessonIndex)=>({chapter:chapter[0],chapterIndex,title:lesson[0],text:lesson[1],number:chapterIndex*10+lessonIndex})));
  const courseStartFen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const courseExercises=[
    {type:"select",title:"Know your king",prompt:"Tap your king on e1. The king is the piece you must protect.",hint:"Find the white king on the back rank, between the queen and bishop.",targets:["e1"],success:"Correct. The king is the most important piece: losing it means checkmate."},
    {type:"select",title:"The queen is worth 9",prompt:"Tap your queen on d1. A queen is worth about 9 points.",hint:"The queen starts on her own colour: d1 for White.",targets:["d1"],success:"Correct. The queen is worth about 9 points because it combines rook and bishop movement."},
    {type:"select",title:"Rooks are worth 5",prompt:"Tap either white rook. Each rook is worth about 5 points.",hint:"The rooks start in the two corners of the back rank.",targets:["a1","h1"],success:"Correct. A rook is worth about 5 points and is strongest on open files."},
    {type:"select",title:"Bishops are worth 3",prompt:"Tap either white bishop. A bishop is worth about 3 points.",hint:"The bishops stand next to the knights.",targets:["c1","f1"],success:"Correct. A bishop is worth about 3 points and moves diagonally."},
    {type:"select",title:"Knights are worth 3",prompt:"Tap either white knight. A knight is worth about 3 points.",hint:"Knights start beside the rooks.",targets:["b1","g1"],success:"Correct. A knight is worth about 3 points and moves in an L shape."},
    {type:"select",title:"Pawns are worth 1",prompt:"Tap a white pawn. A pawn is worth about 1 point.",hint:"Choose one of the eight pieces in front of the back rank.",targets:["a2","b2","c2","d2","e2","f2","g2","h2"],success:"Correct. A pawn is worth about 1 point, but can promote if it reaches the last rank."},
    {type:"move",title:"Control the centre",prompt:"Move a white centre pawn two squares: e2 to e4 or d2 to d4. Central squares help your pieces become active.",hint:"The two central pawns are on the d-file and e-file.",fen:courseStartFen,moves:["e2e4","d2d4"],success:"Well played. A central pawn move fights for space and opens lines for your pieces."},
    {type:"move",title:"Develop a knight",prompt:"Move a knight toward the centre: g1 to f3 or b1 to c3.",hint:"Knights move in an L shape. Aim toward the four central squares.",fen:courseStartFen,moves:["g1f3","b1c3"],success:"Good development. A central knight controls more useful squares than one sitting on the edge."},
    {type:"move",title:"Develop your bishop",prompt:"The centre is already open. Develop your f1 bishop to c4, where it aims toward the centre.",hint:"The e-pawn has moved, so the bishop now has a clear diagonal.",fen:"rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",moves:["f1c4"],success:"Correct. You opened the diagonal and developed the bishop to an active square."},
    {type:"move",title:"Castle to safety",prompt:"Castle kingside or queenside. The king must move two squares toward its rook.",hint:"Both sides are clear and castling rights are available in this practice position.",fen:"4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1",moves:["e1g1","e1c1"],success:"Nice. Castling moves your king toward safety and brings a rook toward the centre."},
    {type:"move",title:"Capture the loose queen",prompt:"Use your rook to capture the undefended black queen on d8.",hint:"The d-file is open between your rook and the queen.",fen:"3q3k/8/8/8/8/8/8/3RK2R w - - 0 1",moves:["d1d8"],success:"You won the queen. Always scan for valuable pieces that are left undefended."},
    {type:"move",title:"Promote a pawn",prompt:"Advance the a7 pawn to a8 and promote it to a queen.",hint:"A pawn reaching the final rank can become a queen, rook, bishop or knight.",fen:"4k3/P7/8/8/8/8/8/4K3 w - - 0 1",moves:["a7a8q"],success:"Excellent. Promotion turns a pawn into a powerful piece, usually a queen."}
  ];
  let courseGame=new Chess(),courseExercise=null,courseSelected=null,courseTargets=[],courseExerciseStep=0,courseExerciseSolved=false;
  function renderCourseBoard(){
    boardHTML($("courseBoard"),courseGame,{selected:courseSelected,targets:courseTargets,onSquare:courseBoardClick,onDrag:courseBoardDrag});
  }
  function courseQuizFor(index){
    const lesson=courseLessons[index],all=courseLessons.filter((_,i)=>i!==index),distractors=[];
    for(let n=0;n<all.length&&distractors.length<3;n++){const pick=all[(index*13+n*17+7)%all.length];if(pick.text!==lesson.text&&!distractors.some(x=>x.text===pick.text))distractors.push(pick);}
    const options=[{text:lesson.text,correct:true},...distractors.map(x=>({text:x.text,correct:false}))],seed=(index*37+11)%4;
    return {options:options.map((_,i)=>options[(i+seed)%4])};
  }
  function showCourseExercise(index){
    const lesson=courseLessons[index],difficulty=index<20?"FOUNDATIONS":index<40?"DEVELOPING":index<60?"INTERMEDIATE":index<80?"ADVANCED":"EXPERT";
    courseExercise=courseQuizFor(index);courseGame=new Chess(courseStartFen);courseSelected=null;courseTargets=[];courseExerciseStep=0;courseExerciseSolved=false;
    $("courseTaskTitle").textContent="Lesson knowledge check";$("courseTaskType").textContent=difficulty+" · CHECKPOINT";
    const host=$("courseTaskPrompt");host.innerHTML="";
    const q=document.createElement("p");q.className="course-quiz-question";
    q.textContent=(index<20?"Which statement correctly explains ":index<40?"You are applying ":index<60?"Which principle best describes ":index<80?"In a practical game, which idea should guide ":"At expert level, which conclusion best follows from ")+lesson.title+"?";
    host.append(q);const choices=document.createElement("div");choices.className="course-quiz-choices";
    courseExercise.options.forEach((option,n)=>{const button=document.createElement("button");button.type="button";button.className="course-quiz-choice";button.textContent=String.fromCharCode(65+n)+". "+option.text;
      button.onclick=()=>{if(courseExerciseSolved)return;if(option.correct){button.classList.add("correct");choices.querySelectorAll("button").forEach(x=>x.disabled=true);finishCourseExercise();}
      else{button.classList.add("incorrect");button.disabled=true;$("courseFeedback").textContent="Not quite. Re-read the lesson and try another answer.";const note=document.createElement("p");note.className="course-quiz-feedback";note.textContent="That statement belongs to a different topic. Try again.";host.append(note);}};
      choices.append(button);});host.append(choices);$("courseTaskHint").hidden=true;$("courseTaskReset").hidden=true;
  }
  function finishCourseExercise(){
    courseExerciseSolved=true;courseSelected=null;courseTargets=[];
    $("courseCompleteButton").disabled=courseDone.includes(courseActive);
    $("courseCompleteButton").textContent=courseDone.includes(courseActive)?"Lesson completed":"Complete lesson";
    $("courseFeedback").textContent="Correct. You understood the key idea. Complete the lesson to unlock the next one.";
  }
  function courseBoardClick(square){
    if(courseExerciseSolved)return;
    const piece=courseGame.get(square);
    if(courseExercise.type==="select"){
      if(courseExercise.targets.includes(square)){finishCourseExercise();}
      else $("courseTaskPrompt").textContent="Not that piece. Try again. "+courseExercise.prompt;
      return;
    }
    if(courseSelected&&courseTargets.includes(square)){
      const from=courseSelected,uci=from+square+(courseExercise.moves[courseExerciseStep].slice(4)||"");
      const expected=courseExercise.moves[courseExerciseStep];
      const move=courseGame.move({from,to:square,promotion:expected.slice(4)||"q"});
      courseSelected=null;courseTargets=[];
      if(move&&uci===expected){
        courseExerciseStep++;
        if(courseExerciseStep>=courseExercise.moves.length)finishCourseExercise();
        else{$("courseTaskPrompt").textContent="Good. Now complete the next move in the instruction.";renderCourseBoard();}
      }else{
        if(move)courseGame.undo();
        $("courseTaskPrompt").textContent="That move is legal, but it does not complete this exercise. Try again.";
        renderCourseBoard();
      }
      return;
    }
    if(piece&&piece.color===courseGame.turn()){
      courseSelected=square;courseTargets=courseGame.moves({square,verbose:true}).map(m=>m.to);
    }else{courseSelected=null;courseTargets=[];}
    renderCourseBoard();
  }
  function courseBoardDrag(from,to){
    if(courseExerciseSolved)return;
    courseSelected=from;
    courseTargets=courseGame.moves({square:from,verbose:true}).map(m=>m.to);
    courseBoardClick(to);
  }

  let courseDone=[];
  try{courseDone=JSON.parse(localStorage.getItem("cz_course_done")||"[]");if(!Array.isArray(courseDone))courseDone=[];}catch(_){courseDone=[];}
  let courseActive=courseDone.length?Math.min(99,Math.max(...courseDone)+1):0;
  function renderCoursePath(){
    const host=$("coursePath");if(!host)return;host.innerHTML="";
    courseLessons.forEach((lesson,i)=>{
      const unlocked=i===0||courseDone.includes(i-1),complete=courseDone.includes(i);
      const node=document.createElement("button");node.type="button";node.className="puzzle-node"+(complete?" complete":"")+(i===courseActive?" active":"")+(unlocked?"":" locked");node.disabled=!unlocked;
      const number=document.createElement("span");number.className="puzzle-node-number";number.textContent=complete?"✓":String(i+1);
      const label=document.createElement("span");label.className="puzzle-node-label";label.textContent=lesson.title;
      const sub=document.createElement("small");sub.textContent=complete?"Completed":lesson.chapter;
      node.append(number,label,sub);node.onclick=()=>showCourseLesson(i);host.append(node);
    });
    $("courseCount").textContent=courseDone.length+" / 100";
  }
  function showCourseLesson(index){
    if(index>0&&!courseDone.includes(index-1))return;
    courseActive=index;const lesson=courseLessons[index];
    const difficulty=index<20?"FOUNDATIONS":index<40?"DEVELOPING":index<60?"INTERMEDIATE":index<80?"ADVANCED":"EXPERT";
    $("courseDifficulty").textContent=difficulty;
    $("courseStage").textContent="LESSON "+(index+1)+" OF 100 · "+difficulty;
    $("courseLessonTitle").textContent=lesson.title;$("courseChapter").textContent="Chapter "+(lesson.chapterIndex+1)+" · "+lesson.chapter;
    $("courseLessonText").textContent=lesson.text;
    $("courseCompleteButton").textContent=courseDone.includes(index)?"Lesson completed":"Complete the board task first";
    $("courseCompleteButton").disabled=true;
    $("courseFeedback").textContent=courseDone.includes(index)?"Completed. You can revisit this lesson and replay its board task.":"Complete the interactive board task to unlock the next lesson.";
    showCourseExercise(index);
    renderCoursePath();
  }
  $("courseCompleteButton").onclick=()=>{
    if(courseDone.includes(courseActive)||!courseExerciseSolved)return;
    courseDone.push(courseActive);courseDone=[...new Set(courseDone)].sort((a,b)=>a-b);
    localStorage.setItem("cz_course_done",JSON.stringify(courseDone));
    $("courseFeedback").textContent="Lesson saved. The next level is now unlocked.";
    if(courseActive<99)showCourseLesson(courseActive+1);else showCourseLesson(courseActive);
  };
  renderCoursePath();showCourseLesson(courseActive);

  let trainerItems = [];
  let trainerIndex = 0;
  let trainerGame = new Chess();
  let trainerMoveIndex = 0;
  let trainerSelected = null;
  let trainerTargets = [];
  let trainerSide = "w";
  let trainerMistakes = 0;
  let customStudies = JSON.parse(localStorage.getItem("cz_custom_studies") || "[]");
  let studyProgress = JSON.parse(localStorage.getItem("cz_study_progress") || "{}");

  function buildTrainerItems() {
    trainerItems = [];
    function addValidated(item) {
      const test = new Chess();
      for (const uci of item.line) {
        const move = test.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});
        if (!move) { console.warn("Skipping invalid study line:", item.name, uci); return; }
      }
      trainerItems.push(item);
    }
    openings.forEach((group, gi) => group.items.forEach((item, ii) => {
      const blackSide = group.name === "Sicilian Defence" || item.name === "Berlin Defence" || item.name === "Slav Defence" || item.name === "Two Knights Defence" || item.name === "Queen's Gambit Declined";
      addValidated({id:"built-"+gi+"-"+ii,group:group.name,name:item.name,level:item.level,line:item.line,notes:item.notes,side:blackSide?"b":"w"});
    }));
    customStudies.forEach((item, i) => addValidated({id:item.id||"custom-"+i,group:"My PGN studies",name:item.name,level:"Imported",line:item.line,notes:item.notes||[],side:"w"}));
  }
  function progressFor(item) {
    return studyProgress[item.id] || {due: 0, interval: 0, reviews: 0, last: 0};
  }
  function renderStudyStats() {
    const now = Date.now();
    $("studyDueCount").textContent = trainerItems.filter(item => progressFor(item).due <= now).length;
    $("studyLearnedCount").textContent = trainerItems.filter(item => progressFor(item).reviews > 0).length;
    $("studyMoveCount").textContent = trainerItems[trainerIndex]?.line.length || 0;
  }
  function renderOpeningTree() {
    buildTrainerItems();
    const host = $("openingTree");
    host.innerHTML = "";
    trainerItems.forEach((item, i) => {
      const p = progressFor(item);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "study-line" + (i === trainerIndex ? " active" : "");
      const due = p.due <= Date.now() ? "Due" : "Learned";
      b.innerHTML = '<span class="study-line-name"></span><span class="study-line-meta"></span>';
      b.querySelector(".study-line-name").textContent = item.name;
      b.querySelector(".study-line-meta").textContent = item.group + " · " + item.level + " · " + due;
      b.onclick = () => startTrainerLine(i);
      host.append(b);
    });
    renderStudyStats();
  }
  function currentTrainerItem() { return trainerItems[trainerIndex] || trainerItems[0]; }
  function renderLesson() {
    boardHTML($("lessonBoard"), trainerGame, {selected: trainerSelected, targets: trainerTargets, onSquare: trainerClick, flipped: trainerSide === "b"});
  }
  function playOpponentMoves() {
    const item = currentTrainerItem();
    while (trainerMoveIndex < item.line.length) {
      const uci = item.line[trainerMoveIndex];
      const moveColor = trainerMoveIndex % 2 === 0 ? "w" : "b";
      if (moveColor === trainerSide) break;
      const move = trainerGame.move({from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] || "q"});
      if (!move) break;
      trainerMoveIndex++;
    }
    renderLesson();
    if (trainerMoveIndex >= item.line.length) finishTrainerLine();
    else $("lessonExplanation").textContent = (trainerSide === "w" ? "White" : "Black") + " to move. Play the next move in the line.";
  }
  function startTrainerLine(index) {
    trainerIndex = index;
    const item = currentTrainerItem();
    trainerSide = item.side;
    trainerMoveIndex = 0;
    trainerMistakes = 0;
    trainerSelected = null;
    trainerTargets = [];
    trainerGame = new Chess();
    $("lessonTitle").textContent = item.name;
    $("lessonSubtitle").textContent = item.group + " · " + item.level + " · Practise as " + (trainerSide === "b" ? "Black" : "White");
    $("studyReview").hidden = true;
    document.querySelectorAll(".study-line").forEach((el,i) => el.classList.toggle("active", i === index));
    renderStudyStats();
    if (trainerSide === "b") playOpponentMoves();
    else {
      renderLesson();
      $("lessonExplanation").textContent = "Your turn as White. Play the first move in the line.";
    }
  }
  function trainerClick(square) {
    const item = currentTrainerItem();
    if (!item || trainerMoveIndex >= item.line.length || trainerMoveIndex % 2 !== (trainerSide === "w" ? 0 : 1)) return;
    const piece = trainerGame.get(square);
    if (trainerSelected && trainerTargets.includes(square)) {
      const expected = item.line[trainerMoveIndex];
      const from = trainerSelected;
      trainerSelected = null;
      trainerTargets = [];
      if (from + square === expected.slice(0,4)) {
        const move = trainerGame.move({from, to:square, promotion:expected[4] || "q"});
        if (move) {
          trainerMoveIndex++;
          trainerMistakes = Math.max(0, trainerMistakes);
          $("lessonExplanation").textContent = "Correct: " + move.san + ".";
          renderLesson();
          if (trainerMoveIndex >= item.line.length) finishTrainerLine();
          else playOpponentMoves();
          return;
        }
      } else {
        trainerMistakes++;
        $("lessonExplanation").textContent = "Not quite. Try another move.";
      }
    }
    if (piece && piece.color === trainerSide && piece.color === trainerGame.turn()) {
      trainerSelected = square;
      trainerTargets = trainerGame.moves({square, verbose:true}).map(m => m.to);
    } else {
      trainerSelected = null;
      trainerTargets = [];
    }
    renderLesson();
  }
  function finishTrainerLine() {
    $("studyReview").hidden = false;
    $("lessonExplanation").textContent = trainerMistakes ? "Line finished. Review the moves you found difficult." : "Excellent. You completed the line.";
  }
  $("lessonRestart").onclick = () => startTrainerLine(trainerIndex);
  $("lessonHint").onclick = () => {
    const item = currentTrainerItem();
    if (!item || trainerMoveIndex >= item.line.length) return;
    const uci = item.line[trainerMoveIndex];
    const moves = trainerGame.moves({verbose:true});
    const hint = moves.find(m => m.from + m.to === uci.slice(0,4));
    $("lessonExplanation").textContent = hint ? "Hint: the move is " + hint.san + "." : "Look for a developing move.";
  };
  
  document.querySelectorAll("[data-rating]").forEach(button => button.addEventListener("click", () => {
    const item = currentTrainerItem();
    if (!item) return;
    const old = progressFor(item);
    const days = button.dataset.rating === "again" ? 0 : button.dataset.rating === "good" ? Math.max(1, old.interval ? old.interval * 2 : 1) : Math.max(3, old.interval ? old.interval * 3 : 3);
    studyProgress[item.id] = {interval:days, due:Date.now() + days * 86400000, reviews:old.reviews + 1, last:Date.now()};
    localStorage.setItem("cz_study_progress", JSON.stringify(studyProgress));
    $("studyReview").hidden = true;
    renderOpeningTree();
    const next = trainerItems.findIndex(x => progressFor(x).due <= Date.now());
    startTrainerLine(next >= 0 ? next : trainerIndex);
  }));
  $("pgnImport").addEventListener("change", event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = new Chess();
      if (!imported.load_pgn(String(reader.result))) {
        msg("That PGN could not be read. Please choose a valid PGN file.");
        return;
      }
      const history = imported.history({verbose:true});
      if (!history.length) {
        msg("No moves were found in that PGN.");
        return;
      }
      const headers = imported.header();
      const name = headers.Event || headers.Opening || file.name.replace(/\.pgn$/i, "");
      const entry = {id:"pgn-" + Date.now(), name, group:"My PGN studies", level:"Imported", line:history.map(m => m.from + m.to + (m.promotion || "")), notes:[]};
      customStudies.push(entry);
      localStorage.setItem("cz_custom_studies", JSON.stringify(customStudies));
      renderOpeningTree();
      startTrainerLine(trainerItems.length - 1);
      msg("PGN imported into your study list.");
      event.target.value = "";
    };
    reader.readAsText(file);
  });
  renderOpeningTree();
  startTrainerLine(0);
  // Live Settings preview: always read the current controls, save them, and redraw
  // with the same renderer and piece assets used by the Play board.
  function renderSettingsBoardPreview(){
    const preview=$("boardPreview");
    if(!preview)return;
    const theme=$("boardTheme")?.value||localStorage.getItem("cz_board_theme")||"crimson";
    const pieces=$("pieceSet")?.value||localStorage.getItem("cz_piece_set")||"chessnut";
    localStorage.setItem("cz_board_theme",theme);
    localStorage.setItem("cz_piece_set",pieces);
    boardHTML(preview,new Chess(),{flipped:false});
    preview.classList.add("chessboard","settings-board-preview");
    preview.dataset.theme=theme;
    preview.dataset.pieceSet=pieces;
    preview.setAttribute("aria-label","Live board preview: "+theme+" board with "+pieces+" pieces");
    preview.classList.remove("preview-updating");
    void preview.offsetWidth;
    preview.classList.add("preview-updating");
  }
  function applyDisplayPrefs(){
    const theme=localStorage.getItem("cz_board_theme")||"crimson";
    const pieces=getPieceSet();
    if($("boardTheme"))$("boardTheme").value=theme;
    if($("pieceSet"))$("pieceSet").value=pieces;
    renderSettingsBoardPreview();
    document.querySelectorAll(".chessboard").forEach(board=>{
      board.dataset.theme=theme;
      board.dataset.pieceSet=pieces;
    });
  }
  function updateDisplayPrefs(){
    const theme=$("boardTheme")?.value||"crimson";
    const pieces=$("pieceSet")?.value||"chessnut";
    localStorage.setItem("cz_board_theme",theme);
    localStorage.setItem("cz_piece_set",pieces);
    renderSettingsBoardPreview();
    refreshBoard();
    renderLesson();
    if(typeof renderPuzzle==="function")renderPuzzle();
  }
  window.czUpdateDisplayPrefs=updateDisplayPrefs;
  $("boardTheme")?.addEventListener("change",updateDisplayPrefs);
  $("pieceSet")?.addEventListener("change",updateDisplayPrefs);
  applyDisplayPrefs();

  // ChessZone puzzle library: local levels always work; ChessVox supplies the shared daily puzzle.
  // Real daily puzzle from Chess.com's public API; rated practice from an independent puzzle server.
  const PUZZLE_API="https://chess.mauriulloa.com/v1",DAILY_PUZZLE_API="https://api.chess.com/pub/puzzle";
  const PUZZLE_BANDS=[{name:"Beginner",min:400,max:999,tag:"BEGINNER"},{name:"Novice",min:1000,max:1399,tag:"NOVICE"},{name:"Intermediate",min:1400,max:1799,tag:"INTERMEDIATE"},{name:"Advanced",min:1800,max:2199,tag:"ADVANCED"},{name:"Expert",min:2200,max:3200,tag:"EXPERT"}];
  const PUZZLE_TOTAL=PUZZLE_BANDS.length,utcDay=()=>Math.floor(Date.now()/86400000);
  let activePuzzle=0,puzzleGame=new Chess(),puzzleSelected=null,puzzleTargets=[],puzzleDone=[];
  try{puzzleDone=JSON.parse(localStorage.getItem("cz_puzzle_bands_v4")||"[]");if(!Array.isArray(puzzleDone))puzzleDone=[];}catch(_){puzzleDone=[];}
  let puzzleLevelData=null,puzzleSolution=[],puzzlePly=0,puzzleBusy=false,puzzleIsDaily=false;
  let puzzleStats={attempts:0,solved:0,streak:0,lastDay:-1,practiceSolved:0,practiceAttempts:0};
  try{puzzleStats={...puzzleStats,...JSON.parse(localStorage.getItem("cz_puzzle_stats_v2")||"{}")};}catch(_){}
  function savePuzzleStats(){localStorage.setItem("cz_puzzle_stats_v2",JSON.stringify(puzzleStats));renderDailyPanel();}
  function renderPuzzle(){if($("puzzleBoard"))boardHTML($("puzzleBoard"),puzzleGame,{selected:puzzleSelected,targets:puzzleTargets,onSquare:puzzleClick,flipped:puzzleLevelData?.solverColor==="black"});}
  function renderDailyPanel(){
    if($("dailyPuzzleDate"))$("dailyPuzzleDate").textContent=new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
    if($("dailyPuzzleTitle"))$("dailyPuzzleTitle").textContent="Puzzle of the Day";
    if($("dailyPuzzleRating"))$("dailyPuzzleRating").textContent="Shared Chess.com daily challenge";
    if($("dailyPuzzleProgress"))$("dailyPuzzleProgress").textContent=puzzleStats.lastDay===utcDay()?"Solved today":"Not solved today";
    if($("dailyPuzzleStreak"))$("dailyPuzzleStreak").textContent=puzzleStats.streak+" day"+(puzzleStats.streak===1?"":"s");
    if($("dailyPuzzleSolved"))$("dailyPuzzleSolved").textContent=String(puzzleStats.solved);
    if($("dailyPuzzleAttempts"))$("dailyPuzzleAttempts").textContent=String(puzzleStats.attempts+puzzleStats.practiceAttempts);
  }
  function renderPuzzlePath(){
    const host=$("puzzlePath");if(!host)return;host.innerHTML="";
    PUZZLE_BANDS.forEach((band,i)=>{const node=document.createElement("button");node.type="button";node.className="puzzle-node"+(puzzleDone.includes(i)?" complete":"")+(i===activePuzzle&&!puzzleIsDaily?" active":"");
      const num=document.createElement("span");num.className="puzzle-node-number";num.textContent=String(i+1);
      const label=document.createElement("span");label.className="puzzle-node-label";label.textContent=band.name;
      const sub=document.createElement("small");sub.textContent=band.min+"–"+band.max+" rating";
      node.append(num,label,sub);node.onclick=()=>loadPuzzle(i);host.append(node);});
    $("puzzleLevelCount").textContent=puzzleDone.length+" / 5 bands tried";$("puzzleXp").textContent=String((puzzleStats.practiceSolved+puzzleStats.solved)*15);
  }
  function setPuzzlePosition(data,isDaily=false){
    const test=new Chess(data.fen);if(test.game_over())throw new Error("Puzzle position has already ended.");
    const line=(data.solution||[]).map(x=>String(x).trim()).filter(Boolean);if(!line.length)throw new Error("Puzzle solution is missing.");
    const verify=new Chess(data.fen);for(const uci of line){if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))throw new Error("Invalid move in puzzle line.");const m=verify.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});if(!m)throw new Error("Puzzle contains an illegal solution move.");}
    puzzleLevelData={...data,isDaily};puzzleSolution=line;puzzlePly=0;puzzleGame=test;puzzleSelected=null;puzzleTargets=[];puzzleIsDaily=isDaily;
    $("puzzleTitle").textContent=data.name||"Tactical challenge";$("puzzleDescription").textContent=data.description||"Find the strongest continuation. The opponent's best replies play automatically.";
    $("puzzleDifficulty").textContent=data.tag||("RATING "+(data.rating||"UNRATED"));
    $("puzzleFeedback").textContent=isDaily?"Today's puzzle is shared by every ChessZone player. Find the best move.":"Calculate checks, captures and threats before choosing.";
    $("puzzleNext").disabled=true;
    const link=$("puzzleSourceLink");if(link){if(data.url){link.href=data.url;link.hidden=false;}else link.hidden=true;}
    renderPuzzle();renderPuzzlePath();renderDailyPanel();
  }
  async function getChessComPuzzle(daily){
    const response=await fetch(daily?DAILY_PUZZLE_API:"https://api.chess.com/pub/puzzle/random",{cache:"no-store"});
    if(!response.ok)throw new Error("Chess.com puzzle service returned "+response.status);
    const data=await response.json();if(!data.fen||!data.pgn)throw new Error("Puzzle data is incomplete.");
    const parsed=new Chess();if(!parsed.load_pgn(data.pgn,{sloppy:true}))throw new Error("Could not parse the published solution.");
    const solution=parsed.history({verbose:true}).map(m=>m.from+m.to+(m.promotion||""));
    return {name:data.title||"Chess.com puzzle",fen:data.fen,solution,solverColor:new Chess(data.fen).turn()==="b"?"black":"white",tag:daily?"DAILY · CHESS.COM":"CHESS.COM · UNRATED",description:"A real published chess puzzle. Find the complete winning continuation.",url:data.url,source:"Chess.com"};
  }
  async function getRatedPuzzle(band){
    const response=await fetch(PUZZLE_API+"/puzzles/random?ratingMin="+band.min+"&ratingMax="+band.max,{cache:"no-store"});
    if(!response.ok)throw new Error("Rated puzzle service returned "+response.status);
    const payload=await response.json(),data=payload.puzzle||payload.data||payload;
    if(!data.id||!data.positionFen)throw new Error("Rated puzzle response is missing its position.");
    const sr=await fetch(PUZZLE_API+"/puzzles/"+encodeURIComponent(data.id)+"/solution",{cache:"no-store"});
    if(!sr.ok)throw new Error("Puzzle solution could not be loaded.");
    const sp=await sr.json(),sd=sp.solution||sp.data||sp,solution=sd.solution||sd.moves||sd;
    if(!Array.isArray(solution))throw new Error("Puzzle solution format is not recognised.");
    return {name:"Rated tactical puzzle",fen:data.positionFen,solution,rating:data.rating,tag:band.tag+" · "+data.rating,description:(data.themes||[]).join(" · ")||"Calculate the forcing line.",solverColor:data.solverColor||"white",url:data.analysisUrl||data.gameUrl,id:data.id};
  }
  async function loadPuzzle(index){
    if(index<0||index>=PUZZLE_TOTAL)return;activePuzzle=index;puzzleBusy=true;puzzleIsDaily=false;
    $("puzzleStage").textContent="RATED TRAINING · "+PUZZLE_BANDS[index].tag;$("puzzleTitle").textContent="Finding a rated puzzle…";
    $("puzzleFeedback").textContent="Loading a real position and validating every move in its solution.";$("puzzleNext").disabled=true;
    try{const data=await getRatedPuzzle(PUZZLE_BANDS[index]);setPuzzlePosition(data,false);$("puzzleFeedback").textContent="Rating "+data.rating+". Your opponent's recorded best replies play automatically.";}
    catch(error){console.warn("Rated feed unavailable; trying Chess.com random:",error);
      try{const data=await getChessComPuzzle(false);data.tag="CHESS.COM · UNRATED · "+PUZZLE_BANDS[index].tag;setPuzzlePosition(data,false);$("puzzleFeedback").textContent="Rated feed unavailable. This is a real Chess.com puzzle; its rating is not published.";}
      catch(fallback){console.error("Puzzle feeds unavailable:",fallback);$("puzzleTitle").textContent="Puzzle service unavailable";$("puzzleFeedback").textContent="Neither puzzle source responded. Try New puzzle again shortly.";}}
    finally{puzzleBusy=false;}
  }
  async function loadDailyPuzzle(){
    navigate("puzzles");puzzleBusy=true;puzzleIsDaily=true;$("puzzleStage").textContent="PUZZLE OF THE DAY";
    $("puzzleTitle").textContent="Loading today's shared puzzle…";$("puzzleFeedback").textContent="Fetching the public Chess.com daily puzzle.";
    try{const data=await getChessComPuzzle(true);setPuzzlePosition(data,true);$("puzzleDifficulty").textContent="DAILY · CHESS.COM";$("puzzleFeedback").textContent="Same daily puzzle for all ChessZone players. Source: Chess.com.";}
    catch(error){console.error("Daily puzzle load failed:",error);$("puzzleTitle").textContent="Today's puzzle could not load";$("puzzleFeedback").textContent="Chess.com did not return a playable puzzle. Try again shortly; no invented position or answer will be shown.";if($("puzzleSourceLink"))$("puzzleSourceLink").hidden=true;}
    finally{puzzleBusy=false;renderDailyPanel();}
  }
  function completePuzzle(){
    if(puzzleIsDaily){const day=utcDay();if(puzzleStats.lastDay!==day){puzzleStats.streak=puzzleStats.lastDay===day-1?puzzleStats.streak+1:1;puzzleStats.lastDay=day;puzzleStats.solved++;}}
    else{puzzleStats.practiceSolved++;puzzleDone=[...new Set([...puzzleDone,activePuzzle])];localStorage.setItem("cz_puzzle_bands_v4",JSON.stringify(puzzleDone));}
    xp+=15;localStorage.setItem("cz_xp",String(xp));$("statXP").textContent=xp;
    $("puzzleFeedback").textContent="Solved. You completed the full tactical line.";$("puzzleNext").disabled=false;
    savePuzzleStats();renderPuzzlePath();renderDailyPanel();renderPuzzle();
  }
  function puzzleClick(square){
    if(puzzleBusy||!puzzleLevelData||(puzzleIsDaily&&puzzleStats.lastDay===utcDay()))return;
    const piece=puzzleGame.get(square);
    if(puzzleSelected&&puzzleTargets.includes(square)){
      const from=puzzleSelected,expected=puzzleSolution[puzzlePly];if(!expected){puzzleSelected=null;puzzleTargets=[];renderPuzzle();return;}
      const target={from:expected.slice(0,2),to:expected.slice(2,4),promotion:expected[4]||""};
      const move=puzzleGame.move({from,to:square,promotion:target.promotion||"q"});puzzleSelected=null;puzzleTargets=[];
      if(puzzleIsDaily)puzzleStats.attempts++;else puzzleStats.practiceAttempts++;savePuzzleStats();
      if(move&&(from+square+(move.promotion||"")===expected||(puzzleGame.game_over()&&puzzleGame.in_checkmate()))){
        puzzlePly++;if(puzzlePly<puzzleSolution.length){const reply=puzzleSolution[puzzlePly],played=puzzleGame.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]||"q"});if(!played){puzzleGame.undo();$("puzzleFeedback").textContent="The puzzle reply could not be replayed. Please load another puzzle.";renderPuzzle();return;}puzzlePly++;}
        if(puzzlePly>=puzzleSolution.length)completePuzzle();else{$("puzzleFeedback").textContent="Correct. The opponent's best reply has been played. Continue.";renderPuzzle();}
      }else{if(move)puzzleGame.undo();$("puzzleFeedback").textContent="Not the solution. Look for checks, captures and threats.";renderPuzzle();}
      return;
    }
    if(piece&&piece.color===puzzleGame.turn()&&piece.color===(puzzleLevelData.solverColor==="black"?"b":"w")){puzzleSelected=square;puzzleTargets=puzzleGame.moves({square,verbose:true}).map(m=>m.to);}
    else{puzzleSelected=null;puzzleTargets=[];}renderPuzzle();
  }
  $("puzzleHint").onclick=()=>{const move=puzzleSolution[puzzlePly];$("puzzleFeedback").textContent=move?"Hint: examine the move to "+move.slice(2,4)+". Check forcing moves first.":"No hint is available.";};
  $("puzzleReset").onclick=()=>puzzleIsDaily?loadDailyPuzzle():loadPuzzle(activePuzzle);
  $("puzzleNext").onclick=()=>puzzleIsDaily?loadDailyPuzzle():loadPuzzle(activePuzzle);
  if($("dailyPuzzleButton"))$("dailyPuzzleButton").onclick=loadDailyPuzzle;
  renderPuzzlePath();renderDailyPanel();loadPuzzle(0);

  // Profile photo picker: validate, resize, save to the signed-in user's row,
  // then update the local display only after the cloud write succeeds.
  const profilePhotoInput=$("profilePhotoInput"),profilePhotoDrop=$("profilePhotoDrop");
  async function handleProfilePhoto(file){
    if(!file)return;
    const message=$("photoMessage"),choose=$("chooseProfilePhoto");
    const allowed=["image/png","image/jpeg","image/webp"],ext=(file.name||"").split(".").pop().toLowerCase();
    if((file.type&&!allowed.includes(file.type))||(!file.type&&!["png","jpg","jpeg","webp"].includes(ext))||file.size>5*1024*1024){message.textContent="Choose a JPG, PNG or WEBP image under 5 MB.";profilePhotoInput.value="";return;}
    if(!user||!supabase){message.textContent="Sign in to save a profile picture.";profilePhotoInput.value="";return;}
    choose.disabled=true;choose.textContent="Preparing…";message.textContent="Preparing picture…";let previewUrl=null;
    try{
      const image=await new Promise((resolve,reject)=>{previewUrl=URL.createObjectURL(file);const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error("Can't open this image. Try JPG or PNG."));img.src=previewUrl;});
      const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image processing unavailable in this browser.");
      const scale=Math.min(1,320/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Could not prepare the image file.")),"image/jpeg",0.82));
      const objectPath=user.id+"/avatar.jpg";
      message.textContent="Uploading picture to your account…";choose.textContent="Uploading…";
      // One stable path per account: upsert replaces the previous image.
      const upload=await supabase.storage.from("profile-avatars").upload(objectPath,blob,{contentType:"image/jpeg",cacheControl:"3600",upsert:true});
      if(upload.error)throw new Error("Cloud image upload failed: "+upload.error.message);
      const publicUrl=supabase.storage.from("profile-avatars").getPublicUrl(objectPath).data.publicUrl+"?v="+Date.now();
      const saved=await supabase.from("cz_profiles").update({avatar_data:publicUrl,updated_at:new Date().toISOString()}).eq("id",user.id).select("id").maybeSingle();
      if(saved.error)throw new Error("Image uploaded, but profile link failed: "+saved.error.message);
      if(!saved.data){
        const fallback=await syncProfile(publicUrl);
        if(!fallback)throw new Error("Image uploaded, but ChessZone could not link it to your profile. Please retry.");
      }
      localStorage.setItem("cz_avatar_data",publicUrl);
      updateAvatarDisplay(publicUrl);
      message.textContent="Profile picture saved to your account.";
    }catch(error){console.error("Profile photo handler:",error);message.textContent=error.message||"Photo could not be processed.";}
    finally{if(previewUrl)URL.revokeObjectURL(previewUrl);choose.disabled=false;choose.textContent="Upload a photo";profilePhotoInput.value="";}
  }
  // The page-level button opens the picker; do not trigger it twice.
  ["dragenter","dragover"].forEach(name=>profilePhotoDrop.addEventListener(name,event=>{event.preventDefault();profilePhotoDrop.classList.add("drag-over");}));
  ["dragleave","drop"].forEach(name=>profilePhotoDrop.addEventListener(name,event=>{event.preventDefault();profilePhotoDrop.classList.remove("drag-over");}));
  profilePhotoDrop.addEventListener("drop",event=>{event.preventDefault();handleProfilePhoto(event.dataTransfer&&event.dataTransfer.files&&event.dataTransfer.files[0]);});

  function renderPlayerBadges(host,rows){
    if(!host)return;host.innerHTML="";
    if(!Array.isArray(rows)||!rows.length){const empty=document.createElement("p");empty.className="muted small-text";empty.textContent="No badge information is available for this profile.";host.append(empty);return;}
    rows.forEach(item=>{
      const card=document.createElement("article");card.className="cz-badge-card"+(item.earned?" is-earned":" is-locked")+" tier-"+item.badge_tier;
      const icon=document.createElement("span");icon.className="cz-badge-icon";icon.textContent=badgeIcons[item.badge_code]||"♟";
      const copy=document.createElement("div");copy.className="cz-badge-copy";
      const title=document.createElement("strong");title.textContent=item.badge_name;
      const description=document.createElement("small");description.textContent=item.badge_description;
      const progress=document.createElement("span");progress.className="cz-badge-progress";progress.textContent=item.earned?"UNLOCKED":(Number(item.progress||0)+" / "+Number(item.goal||0));
      copy.append(title,description,progress);card.append(icon,copy);host.append(card);
    });
  }
  async function loadPlayerBadgeData(targetUserId,host){
    try{
      if(!supabase||!targetUserId){
        renderPlayerBadges(host,[]);
        return [];
      }
      const requestKey=String(targetUserId);
      let request=badgeRequestsInFlight.get(requestKey);
      if(!request){
        request=(async()=>{
          let lastError=null;
          for(let attempt=0;attempt<2;attempt++){
            try{
              const result=await supabase.rpc("cz_player_badges",{target_user_id:targetUserId});
              if(result.error)throw result.error;
              if(!Array.isArray(result.data))throw new Error("Badge service returned an unexpected response.");
              return result.data;
            }catch(error){
              lastError=error;
              console.warn("Player badges request attempt "+(attempt+1)+" failed:",error);
              if(attempt===0)await new Promise(resolve=>setTimeout(resolve,350));
            }
          }
          throw lastError||new Error("Badge service did not return data.");
        })();
        badgeRequestsInFlight.set(requestKey,request);
        request.then(
          ()=>{if(badgeRequestsInFlight.get(requestKey)===request)badgeRequestsInFlight.delete(requestKey);},
          ()=>{if(badgeRequestsInFlight.get(requestKey)===request)badgeRequestsInFlight.delete(requestKey);}
        );
      }
      const rows=await request;
      if(user&&targetUserId===user.id){
        const earned=rows.filter(item=>item&&item.earned).map(item=>item.badge_code).filter(Boolean).sort();
        const seenKey="cz_seen_badges_"+targetUserId;
        try{
          const saved=localStorage.getItem(seenKey);
          if(saved!==null){
            const previous=new Set(JSON.parse(saved)||[]);
            const newlyEarned=rows.filter(item=>item&&item.earned&&!previous.has(item.badge_code)).map(item=>item.badge_name).filter(Boolean);
            if(newlyEarned.length)msg("Badge unlocked: "+newlyEarned.slice(0,2).join(", ")+(newlyEarned.length>2?" +"+(newlyEarned.length-2)+" more":""));
          }
          localStorage.setItem(seenKey,JSON.stringify(earned));
        }catch(storageError){console.warn("Could not save badge notification state:",storageError);}
      }
      renderPlayerBadges(host,rows);
      return rows;
    }catch(error){
      console.error("Player badges loader failed:",error);
      const message=error&&error.message?error.message:String(error||"Unknown error");
      if(host){
        host.innerHTML="";
        const note=document.createElement("p");
        note.className="muted small-text";
        note.textContent="Badges could not load: "+message;
        host.append(note);
      }
      return [];
    }
  }
  async function refreshProfileOverview(){
    if(!supabase||!user)return;
    const detailsNote=$("profileDetailsMessage");
    const badgeHost=$("profileBadgeGrid");
    if(badgeHost)badgeHost.innerHTML='<p class="muted small-text">Loading your badges…</p>';
    // Each profile section loads independently. A profile-row error must not
    // prevent badge rendering or leave every statistic at its HTML default.
    const badgePromise=loadPlayerBadgeData(user.id,badgeHost).catch(error=>{
      console.warn("Profile badge load:",error.message||error);
      if(badgeHost)badgeHost.innerHTML='<p class="muted small-text">Badges could not load. Please try again.</p>';
    });
    $("profileRating").textContent=String(Number(playerElo)||500);
    const joinedFallback=user.created_at||null;
    $("profileJoined").textContent=joinedFallback?new Date(joinedFallback).toLocaleDateString(undefined,{month:"short",year:"numeric"}):"—";
    try{
      const {data:profile,error}=await supabase.from("cz_profiles").select("bio,location,created_at,elo,country_code,flair_code").eq("id",user.id).maybeSingle();
      if(error)throw error;
      $("profileBioInput").value=profile?.bio||"";
      $("profileLocationInput").value=profile?.location||"";
      currentCountryCode=profile?.country_code||"";currentFlairCode=profile?.flair_code||"none";
      $("profileCountryInput").value=currentCountryCode;$("profileFlairInput").value=currentFlairCode;
      applyStaffBadges();$("profileCountryInput").dispatchEvent(new Event("change"));
      const rating=Number(profile?.elo)||Number(playerElo)||500;
      $("profileRating").textContent=String(rating);
      const joined=profile?.created_at||joinedFallback;
      $("profileJoined").textContent=joined?new Date(joined).toLocaleDateString(undefined,{month:"short",year:"numeric"}):"—";
    }catch(error){
      console.warn("Profile identity details:",error.message||error);
      if(detailsNote)detailsNote.textContent="Some profile details could not be refreshed: "+(error.message||"Database unavailable.");
    }
    try{
      const {data:matches,error,count}=await supabase.from("cz_game_history").select("result,played_at",{count:"exact"}).eq("user_id",user.id).order("played_at",{ascending:false}).limit(2000);
      if(error)throw error;
      const rows=matches||[];
      const winsCount=rows.filter(x=>x.result==="win").length;
      const lossesCount=rows.filter(x=>x.result==="loss").length;
      const drawsCount=rows.filter(x=>x.result==="draw").length;
      let best=0,run=0;
      rows.slice().reverse().forEach(x=>{if(x.result==="win"){run++;best=Math.max(best,run);}else run=0;});
      $("profileGames").textContent=String(count??rows.length);
      $("profileWins").textContent=String(winsCount);
      $("profileLosses").textContent=String(lossesCount);
      $("profileDraws").textContent=String(drawsCount);
      $("profileWinRate").textContent=(winsCount+lossesCount?Math.round(winsCount/(winsCount+lossesCount)*100):0)+"%";
      $("profileBestStreak").textContent=String(best);
      if(detailsNote&&detailsNote.dataset.saved!=="true")detailsNote.textContent="Your bio, location, country flag and flair appear on your player profile.";
    }catch(error){
      console.warn("Profile match statistics:",error.message||error);
      if(detailsNote)detailsNote.textContent="Match statistics could not be loaded: "+(error.message||"Database unavailable.");
    }
    await badgePromise;
  }
  function updateStats(){if($("statWins"))$("statWins").textContent=wins;if($("statXP"))$("statXP").textContent=xp;}updateStats();
  renderLastGames();
  // Restore only a real authenticated account; a remembered display name is not a login.
  async function restoreSavedLogin(){
    if(!window.supabase){$("usernameInput").focus();return;}
    try{
      supabase=createChessZoneClient();
      const {data,error}=await supabase.auth.getSession();
      if(error)throw error;
      const sessionUser=data.session?.user;
      if(sessionUser&&!sessionUser.is_anonymous){
        user=sessionUser;
        let profileResult=await supabase.from("cz_profiles").select("username,elo,avatar_data,country_code,flair_code").eq("id",user.id).maybeSingle();
        if(profileResult.error&&/avatar_data|column/i.test(profileResult.error.message))profileResult=await supabase.from("cz_profiles").select("username,elo").eq("id",user.id).maybeSingle();
        const {data:profile,error:profileError}=profileResult;
        if(profileError)throw profileError;
        if(profile&&isSafeUsername(profile.username)){
          username=profile.username;playerElo=Number(profile.elo)||500;
          localStorage.setItem("cz_username",username);localStorage.setItem("cz_elo",String(playerElo));
          if(profile.avatar_data)localStorage.setItem("cz_avatar_data",profile.avatar_data);
          else localStorage.removeItem("cz_avatar_data");
          showApp();return;
        }
      }
    }catch(error){console.warn("Saved account restore:",error.message);}
    username="";localStorage.removeItem("cz_username");
    $("usernameInput").focus();
  }

  // Match chat is an isolated feature. It reads the active room state but
  // never calls game joining, move submission, board sync, clocks or results.
  let czChatChannel=null,czChatRoomId=null,czChatBusy=false,czChatSeen=new Set(),czChatGeneration=0,czChatPollTimer=null;
  function czChatSetStatus(message,state="connecting"){
    const note=$("czChatStatus"),connection=$("czChatConnection"),label=$("czChatConnectionLabel");
    if(note)note.textContent=message;
    if(connection)connection.dataset.state=state;
    if(label)label.textContent=state==="connected"?"CONNECTED":state==="error"?"OFFLINE":"CONNECTING";
  }
  function czChatCopyAvatar(sourceId,targetId,fallback){
    const target=$(targetId),source=$(sourceId);if(!target)return;
    target.innerHTML="";
    const image=source?.querySelector("img");
    if(image){const copy=image.cloneNode(true);copy.alt="";target.append(copy);}
    else target.textContent=source?.textContent?.trim()||fallback;
  }
  function czChatSyncPlayers(){
    const selfName=$("czChatSelfName"),opponentName=$("czChatOpponentName");
    if(selfName)selfName.textContent=username||"You";
    if(opponentName)opponentName.textContent=$("opponentName")?.textContent?.trim()||"Opponent";
    const liveOpponentName=opponentName?.textContent||"Opponent";
    $("czChatMessages")?.querySelectorAll(".cz-chat-message:not(.mine) .cz-chat-message-meta strong").forEach(node=>{node.textContent=liveOpponentName;});
    czChatCopyAvatar("myBoardAvatar","czChatSelfAvatar","♔");
    czChatCopyAvatar("opponentBoardAvatar","czChatOpponentAvatar","♚");
  }
  function czChatRenderRow(row,forceScroll=false){
    const host=$("czChatMessages");if(!host||!row)return;
    const pending=[...host.querySelectorAll(".cz-chat-message.is-pending")].find(node=>node.dataset.pendingMessage===String(row.message||"")&&node.dataset.pendingSender===String(row.sender_id||""));
    if(pending)pending.remove();
    if(czChatSeen.has(String(row.id)))return;
    const wasNearBottom=host.scrollHeight-host.scrollTop-host.clientHeight<75;
    czChatSeen.add(String(row.id));
    host.querySelector(".cz-chat-empty-state")?.remove();
    const mine=String(row.sender_id)===String(user?.id);
    const bubble=document.createElement("article");
    bubble.className="cz-chat-message"+(mine?" mine":"");
    bubble.dataset.messageId=String(row.id);
    bubble.dataset.createdAt=String(row.created_at||"");
    const meta=document.createElement("div");meta.className="cz-chat-message-meta";
    const who=document.createElement("strong");who.textContent=mine?(username||"You"):($("opponentName")?.textContent?.trim()||"Opponent");
    const time=document.createElement("time");const date=new Date(row.created_at);
    time.dateTime=row.created_at||"";
    time.textContent=Number.isNaN(date.getTime())?"":date.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
    const body=document.createElement("p");body.textContent=String(row.message||"");
    meta.append(who,time);bubble.append(meta,body);host.append(bubble);
    const messages=[...host.querySelectorAll(".cz-chat-message")];
    messages.sort((a,b)=>{const delta=new Date(a.dataset.createdAt).getTime()-new Date(b.dataset.createdAt).getTime();return delta||String(a.dataset.messageId).localeCompare(String(b.dataset.messageId),undefined,{numeric:true});});
    messages.forEach(node=>host.append(node));
    if(forceScroll||wasNearBottom||mine)host.scrollTop=host.scrollHeight;
  }
  async function czChatLoad(room,generation){
    const {data,error}=await supabase.from("cz_game_chat").select("id,game_id,sender_id,message,created_at").eq("game_id",room).order("created_at",{ascending:true}).limit(150);
    if(error)throw error;
    if(generation!==czChatGeneration||czChatRoomId!==room)return;
    const host=$("czChatMessages");if(!host)return;
    if(!data?.length&&!host.querySelector(".cz-chat-message")){
      host.innerHTML='<div class="cz-chat-empty-state"><span aria-hidden="true">✦</span><strong>Make the first move.</strong><p>Say hello to your opponent while you play.</p></div>';
      return;
    }
    (data||[]).forEach(row=>czChatRenderRow(row));
    host.scrollTop=host.scrollHeight;
  }
  async function czChatAttach(room){
    if(!supabase||!user||!room)return;
    const normalizedRoom=String(room);
    if(czChatRoomId===normalizedRoom&&czChatPollTimer)return;
    const generation=++czChatGeneration,previousChannel=czChatChannel;
    czChatChannel=null;czChatRoomId=normalizedRoom;czChatSeen.clear();
    if(czChatPollTimer){clearInterval(czChatPollTimer);czChatPollTimer=null;}
    // Never block chat startup while waiting for an old Realtime channel
    // to close. Database polling is independent and starts immediately.
    if(previousChannel)Promise.resolve(supabase.removeChannel(previousChannel)).catch(removeError=>console.warn("Chat channel cleanup:",removeError?.message||removeError));
    if(generation!==czChatGeneration)return;
    const panel=$("czLiveChat"),host=$("czChatMessages");
    if(panel)panel.classList.remove("is-expanded");
    const toggle=$("czChatToggle");if(toggle){toggle.setAttribute("aria-expanded","false");toggle.title="Open chat";}
    czChatUpdateComposer();
    if(host)host.innerHTML='<div class="cz-chat-empty-state"><span aria-hidden="true">…</span><strong>Opening match chat</strong><p>Loading messages from this game.</p></div>';
    czChatSyncPlayers();czChatSetStatus("Opening your private match chat…","connecting");
    // Start polling before the first read. A temporary read failure must not
    // prevent later retries or leave the composer permanently disconnected.
    czChatPollTimer=setInterval(()=>{
      if(generation!==czChatGeneration||czChatRoomId!==normalizedRoom)return;
      czChatLoad(normalizedRoom,generation).then(()=>{
        if(generation===czChatGeneration)czChatSetStatus("Chat ready · messages refresh automatically.","connected");
      }).catch(error=>{
        if(generation===czChatGeneration)czChatSetStatus("Chat read failed: "+(error.message||"Retrying automatically."),"error");
      });
    },2000);
    const channel=supabase.channel("cz-live-chat-"+normalizedRoom)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"cz_game_chat",filter:"game_id=eq."+normalizedRoom},payload=>{
        if(generation===czChatGeneration&&czChatRoomId===normalizedRoom)czChatRenderRow(payload.new);
      })
      .subscribe(status=>{
        if(generation!==czChatGeneration||czChatRoomId!==normalizedRoom)return;
        if(status==="SUBSCRIBED")czChatSetStatus("Connected · only these two players can read this chat.","connected");
        else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")czChatSetStatus("Live updates are reconnecting; database refresh remains active.","connected");
      });
    czChatChannel=channel;
    try{
      await czChatLoad(normalizedRoom,generation);
      if(generation===czChatGeneration)czChatSetStatus("Chat ready · messages refresh automatically.","connected");
    }catch(error){
      if(generation===czChatGeneration)czChatSetStatus("Chat read failed: "+(error.message||"Retrying automatically."),"error");
    }
  }
  async function czChatDetach(){
    const generation=++czChatGeneration;czChatRoomId=null;
    if(czChatPollTimer){clearInterval(czChatPollTimer);czChatPollTimer=null;}
    if(czChatChannel&&supabase){const old=czChatChannel;czChatChannel=null;await supabase.removeChannel(old);}
    if(generation!==czChatGeneration)return;
    const panel=$("czLiveChat");if(panel){panel.hidden=true;panel.classList.remove("is-expanded");}
    const toggle=$("czChatToggle");if(toggle){toggle.setAttribute("aria-expanded","false");toggle.title="Open chat";}
    czChatUpdateComposer();
    const host=$("czChatMessages");if(host)host.innerHTML="";
    czChatSeen.clear();czChatSetStatus("Only players in this match can see these messages.","connecting");
  }
  const czChatInput=$("czChatInput"),czChatSend=$("czChatSend"),czChatCount=$("czChatCount");
  function czChatUpdateComposer(){
    const length=czChatInput?.value.length||0;
    const activeRoom=czChatRoomId||(roomId&&(onlineColor==="w"||onlineColor==="b")?String(roomId):null);
    if(czChatCount)czChatCount.textContent=length+" / 500";
    if(czChatSend)czChatSend.disabled=!String(czChatInput?.value||"").trim()||!activeRoom||czChatBusy;
  }
  czChatInput?.addEventListener("input",czChatUpdateComposer);
  function czSetMatchTab(tab){
    const side=$("matchSidePanel"),history=$("czHistoryTab"),chat=$("czChatTab");
    const historyPanel=$("gameToolsPanel"),chatPanel=$("czLiveChat");
    if(!side||!history||!chat||!historyPanel||!chatPanel)return;
    // The click itself owns panel selection. It must not wait for chat
    // subscription state or be vetoed by the polling watcher.
    const selected=tab==="chat"?"chat":"history";
    side.dataset.activeTab=selected;
    history.classList.toggle("is-active",selected==="history");
    chat.classList.toggle("is-active",selected==="chat");
    history.setAttribute("aria-selected",String(selected==="history"));
    chat.setAttribute("aria-selected",String(selected==="chat"));
    historyPanel.hidden=selected!=="history";
    chatPanel.hidden=selected!=="chat";
    historyPanel.setAttribute("aria-labelledby","czHistoryTab");
    chatPanel.setAttribute("aria-labelledby","czChatTab");
    history.setAttribute("tabindex",selected==="history"?"0":"-1");
    chat.setAttribute("tabindex",selected==="chat"?"0":"-1");
    if(selected==="chat"){
      chatPanel.classList.remove("is-expanded");
      if(roomId&&(onlineColor==="w"||onlineColor==="b")&&(czChatRoomId!==String(roomId)||!czChatPollTimer))czChatAttach(String(roomId));
    }
  }
  // Inline handlers call this stable public bridge, avoiding a silent no-op
  // if another script replaces or delays a listener during the match.
  window.czSwitchMatchTab=function(tab){czSetMatchTab(tab);};
  $("czChatToggle")?.addEventListener("click",()=>{
    const panel=$("czLiveChat"),button=$("czChatToggle");if(!panel||!button)return;
    const expanded=panel.classList.toggle("is-expanded");
    button.setAttribute("aria-expanded",String(expanded));button.title=expanded?"Hide chat":"Open chat";
  });
  async function czChatSendMessage(event){
    event.preventDefault();
    const message=czChatInput?.value.trim();
    const room=czChatRoomId||(roomId&&(onlineColor==="w"||onlineColor==="b")?String(roomId):null);
    const generation=czChatGeneration;
    if(!message||!room||!user||czChatBusy)return;
    // Show the sender's message immediately, before the network round trip.
    // The pending bubble is removed when the database-confirmed row arrives.
    const host=$("czChatMessages"),pendingId="pending-"+Date.now()+"-"+Math.random().toString(36).slice(2);
    const pendingRow={id:pendingId,sender_id:user.id,message,created_at:new Date().toISOString()};
    if(host){
      host.querySelector(".cz-chat-empty-state")?.remove();
      const bubble=document.createElement("article");
      bubble.className="cz-chat-message mine is-pending";
      bubble.dataset.messageId=pendingId;
      bubble.dataset.createdAt=pendingRow.created_at;
      bubble.dataset.pendingMessage=message;
      bubble.dataset.pendingSender=String(user.id);
      const meta=document.createElement("div");meta.className="cz-chat-message-meta";
      const who=document.createElement("strong");who.textContent=username||"You";
      const time=document.createElement("time");time.textContent="Sending…";
      const body=document.createElement("p");body.textContent=message;
      meta.append(who,time);bubble.append(meta,body);host.append(bubble);host.scrollTop=host.scrollHeight;
    }
    czChatBusy=true;czChatUpdateComposer();
    try{
      const {error}=await supabase.from("cz_game_chat").insert({game_id:room,sender_id:user.id,message});
      if(error)throw error;
      if(generation===czChatGeneration&&czChatRoomId===room){
        if(czChatInput)czChatInput.value="";
        czChatUpdateComposer();
        czChatSetStatus("Message accepted by the server.","connected");
        try{await czChatLoad(room,generation);}
        catch(loadError){czChatSetStatus("Message is saved. Waiting to refresh chat: "+(loadError.message||"Retrying automatically."),"error");}
      }
    }catch(error){
      if(generation===czChatGeneration){
        host?.querySelector('[data-message-id="'+pendingId+'"]')?.remove();
        czChatSetStatus("Message not sent: "+(error.message||"Please try again."),"error");
      }
    }finally{
      czChatBusy=false;czChatUpdateComposer();
      if(czChatRoomId===room)czChatInput?.focus();
    }
  }
  // Bind sending directly to the button; never depend on native form navigation.
  window.czSendChatMessage=czChatSendMessage;
  czChatSend?.addEventListener("click",czChatSendMessage);
  $("czChatForm")?.addEventListener("submit",czChatSendMessage);
  czChatInput?.addEventListener("keydown",event=>{
    if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();czChatSendMessage(event);}
  });
  // This read-only watcher observes the already-established online room.
  // It does not modify any game lifecycle or move-synchronization code.
  setInterval(()=>{
    if(!supabase||!user)return;
    // The active room and verified player colour are the authoritative
    // indicators for an online match. Do not depend on the UI's gameStarted
    // flag, which can be reset by lobby transitions while a room is restoring.
    // A room id plus the assigned player colour identifies the online match.
    // The tab bar must not depend on the history card's hidden state.
    const activeRoom=(roomId&&(onlineColor==="w"||onlineColor==="b"))?String(roomId):null;
    const panel=$("czLiveChat"),tabs=$("czMatchTabs"),chatTab=$("czChatTab"),historyTab=$("czHistoryTab"),side=$("matchSidePanel");
    if(tabs)tabs.hidden=!activeRoom;
    if(chatTab)chatTab.hidden=!activeRoom;
    if(activeRoom){
      if(activeRoom!==czChatRoomId||!czChatPollTimer)czChatAttach(activeRoom);
      czChatSyncPlayers();
      // The watcher manages connection availability only. It never changes
      // the selected tab or toggles the two content panels.
    }else{
      if(czChatRoomId)czChatDetach();
      if(side&&side.dataset.activeTab==="chat")czSetMatchTab("history");
      const historyPanel=$("gameToolsPanel"),chatPanel=$("czLiveChat");
      if(historyPanel)historyPanel.hidden=true;
      if(chatPanel)chatPanel.hidden=true;
    }
  },500);
  czChatUpdateComposer();
  restoreSavedLogin().catch(error=>{console.error("ChessZone startup error:",error);$("usernameInput").focus();});
})();

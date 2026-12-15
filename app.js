const $=id=>document.getElementById(id);
function load(key,fallback){
  try {return JSON.parse(localStorage.getItem('rookridge.'+key))??fallback;}
  catch{return fallback;}
}
function save(key,value){
  try{localStorage.setItem('rookridge.'+key,JSON.stringify(value));}
  catch{}
}
const prefs={name:'Player',theme:'ridge',style:'classic',sound:false,...load('prefs',{})};
// Set this URL before publishing if all visitors should share the same room server.
const DEFAULT_SERVER='';
const palettes={ridge:['Ridge','#e1cda3','#719473'],slate:['Slate','#cbdbe3','#607b94'],walnut:['Walnut','#f1d4aa','#966747'],dusk:['Dusk','#dec9e7','#82719e'],sand:['Sandstone','#f0d996','#a8894c']};
const solid={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const hollow={k:'♔',q:'♕',r:'♖',b:'♗',n:'♘',p:'♙'};
const ratings=Array.from({length:36},(_,i)=>(i+1)*100);
const escapeText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sideName=side=>side==='w'?'White':'Black';
const apiCache=load('tokens',{});
let game=load('offline',null), room=null, poll=null, pending=false, epoch=0, selected=-1, viewed=null, flipped=game?.side==='b';
let worker=null, thinking=false, audio=null, resignArmed=false;
const initialServer=DEFAULT_SERVER||(location.protocol.startsWith('http')&&!location.hostname.endsWith('.github.io')?location.origin:'');
let server=load('server',initialServer), clubCode=load('clubs',{})[server]||'';
const today=new Date().toISOString().slice(0,10);
const displayDate=new Intl.DateTimeFormat('en',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(today+'T00:00:00Z'));
const dailyProgress=load('daily',{});
const board=$('board'), dialog=$('dialog');
const variantOptions=chosen=>Object.entries(Chess.variants).map(([id,v])=>'<option value="'+id+'" '+(id===chosen?'selected':'')+'>'+v.label+'</option>').join('');
const ratingOptions=chosen=>ratings.map(r=>'<option value="'+r+'" '+(r===chosen?'selected':'')+'>'+r+(r===3600?' · Summit':'')+'</option>').join('');
function glyph(piece){
  const [side,type]=piece;
  const symbol=prefs.style==='letters'?type.toUpperCase():prefs.style==='outline'&&side==='w'?hollow[type]:solid[type];
  return '<span aria-hidden="true" class="glyph '+(side==='w'?'white':'black')+(prefs.style==='letters'?' letters':'')+'">'+symbol+'</span>';
}
function applyPalette(){
  const [,light,dark]=palettes[prefs.theme]||palettes.ridge;
  document.documentElement.style.setProperty('--light',light);
  document.documentElement.style.setProperty('--dark',dark);
}
function tone(capture){
  if(!prefs.sound||!audio) return;
  const t=audio.currentTime, osc=audio.createOscillator(), gain=audio.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(capture?207:390,t);osc.frequency.exponentialRampToValueAtTime(100,t+.11);
  gain.gain.setValueAtTime(.12,t);gain.gain.exponentialRampToValueAtTime(.001,t+.12);
  osc.connect(gain).connect(audio.destination);osc.start(t);osc.stop(t+.14);
}
function unlockSound(){
  if(!prefs.sound||!window.AudioContext) return;
  audio ||= new AudioContext();
  if(audio.state==='suspended') void audio.resume().catch(()=>{});
}
function openDialog(title,html){
  $('dialog-title').textContent=title;$('dialog-body').innerHTML=html;
  if(!dialog.open) dialog.showModal();
  $('dialog-body').querySelector('input,select,button')?.focus();
}
function closeDialog(){if(dialog.open)dialog.close();}
$('dialog-close').onclick=closeDialog;
dialog.addEventListener('click',event=>{if(event.target===dialog) closeDialog();});
function setHome(show){
  $('home').hidden=!show;$('match').hidden=show;
  document.body.classList.toggle('in-game',!show);
  $('resume').hidden=!game&&!room;
  const state=room?.state||game?.states.at(-1);
  if(state) $('resume').textContent=room?'Resume room '+room.code+' ›':'Resume '+Chess.variants[state.variant].label+' match ›';
  $('daily-date').textContent=displayDate.toUpperCase()+' UTC';
  $('daily-caption').textContent=dailyProgress.date===today&&dailyProgress.result ? dailyProgress.result : 'Play today’s opening against the daily bot';
}
function goHome(){closeDialog();setHome(true);}
$('home-button').onclick=goHome;$('brand').onclick=goHome;
$('resume').onclick=()=>{setHome(false);render();queueBot();};
$('help').onclick=()=>openDialog('How to play',
  '<div class="stack small"><div class="detail"><strong>Make a move</strong><p>Select a piece, then a highlighted square. Keyboard players can use the arrow keys to move between squares and Enter to select. Pick a piece when a pawn promotes.</p></div>'+
  Object.entries(Chess.variants).map(([key,v])=>'<div class="detail"><strong>'+v.label+'</strong><p>'+v.description+(key==='circular'?' A rook can travel around a ring, while bishops curve through adjacent rings.':'')+'</p></div>').join('')+
  '<div class="detail"><strong>Bot levels and replay</strong><p>Bot Elo labels are estimates. Play earlier moves back using the move list or replay buttons. Resume live play with the last replay button.</p></div></div>');
function setup(mode,initial='classic'){
  const defaults=load('setup',{rating:1200,color:'w'});
  openDialog(mode==='local'?'Pass & play':mode==='variant'?'Chess variants':'Play a bot',
    '<form class="stack" id="setup-form"><label class="field">Variant<select id="variant-select">'+variantOptions(initial)+'</select></label>'+
    '<p class="small detail" id="variant-description"></p>'+
    (mode==='local'?'':'<label class="field">Bot level · Estimated Elo<select id="rating-select">'+ratingOptions(defaults.rating)+'</select></label>'+
      '<label class="field">Play as<select id="color-select"><option value="w">White</option><option value="b">Black</option><option value="random">Random</option></select></label>')+
    '<button class="primary">Start match</button></form>');
  const variant=$('variant-select'), update=()=>$('variant-description').textContent=Chess.variants[variant.value].description;
  if($('color-select')) $('color-select').value=defaults.color;
  variant.onchange=update;update();
  $('setup-form').onsubmit=e=>{
    e.preventDefault();
    const rating=Number($('rating-select')?.value||1200), color=$('color-select')?.value||'w';
    if(mode!=='local')save('setup',{rating,color});
    startLocal(mode==='local'?'local':'bot',variant.value,rating,color==='random'?(Math.random()<.5?'w':'b'):color);
  };
}
function customize(){
  openDialog('Customize','<form class="stack" id="custom-form">'+
    '<label class="field">Nickname<input id="nickname" value="'+escapeText(prefs.name)+'" maxlength="24" autocomplete="off"></label>'+
    '<label class="field">Board palette<select id="palette">'+Object.entries(palettes).map(([id,p])=>'<option value="'+id+'">'+p[0]+'</option>').join('')+'</select></label>'+
    '<label class="field">Piece style<select id="piece-style"><option value="classic">Club silhouettes</option><option value="outline">Outlined white</option><option value="letters">Letter tokens</option></select></label>'+
    '<div class="profile-preview" id="preview"></div>'+
    '<label class="field check"><input id="sound" type="checkbox" '+(prefs.sound?'checked':'')+'> Move sounds</label><button class="primary">Save style</button></form>');
  const styleAtStart=prefs.style, themeAtStart=prefs.theme;
  let committed=false;
  $('palette').value=prefs.theme;$('piece-style').value=prefs.style;
  const preview=()=>{
    prefs.theme=$('palette').value;prefs.style=$('piece-style').value;applyPalette();
    $('preview').innerHTML=['wk','bq','wr','bb','wn','bp'].map(p=>'<span>'+glyph(p)+'</span>').join('');
  };
  dialog.addEventListener('close',()=>{if(!committed){prefs.style=styleAtStart;prefs.theme=themeAtStart;applyPalette();} if(!$('match').hidden)render();},{once:true});
  $('palette').onchange=preview;$('piece-style').onchange=preview;preview();
  $('custom-form').onsubmit=e=>{
    e.preventDefault();const former=prefs.name;
    prefs.name=$('nickname').value.trim()||'Player';prefs.sound=$('sound').checked;committed=true;
    save('prefs',prefs);unlockSound();closeDialog();
    if(former!==prefs.name&&apiCache[server]) api('/api/profile/name',{name:prefs.name}).catch(()=>{});
  };
}
function randomSeed(source){
  let seed=2166136261;
  for(const c of source) seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
const openings=[
  [[52,36],[12,28],[62,45],[1,18]],
  [[51,35],[11,27],[50,34],[12,20]],
  [[52,36],[10,26],[62,45],[11,19]],
  [[50,34],[12,28],[57,42],[6,21]],
  [[51,35],[6,21],[50,34],[14,22]],
  [[52,36],[12,20],[51,35],[11,27]],
  [[62,45],[11,27],[50,34],[10,18]]
];
$('daily').onclick=()=>startLocal('daily','classic',1700,'w');
function stopBot(){
  if(worker){worker.terminate();worker=null;}
  thinking=false;epoch++;
}
function leaveRoom(){
  clearTimeout(poll);poll=null;room=null;pending=false;
}
function startLocal(mode,variant,rating,side){
  closeDialog();leaveRoom();stopBot();selected=-1;viewed=null;resignArmed=false;flipped=side==='b';
  const state=Chess.initial(variant);
  game={mode,variant,rating,side,states:[state],labels:[],moves:[],keys:[Chess.key(state)],result:null};
  if(mode==='daily'){
    game.date=today;
    const rand=randomSeed(today);
    for(const [from,to] of openings[Math.floor(rand()*openings.length)]){
      const played=Chess.move(game.states.at(-1),from,to);
      commitLocal(played,false);
    }
    game.openingLength=game.labels.length;
  }
  save('offline',game);$('match-note').textContent='';setHome(false);render();queueBot();
}
function commitLocal(played,interactive=true){
  const before=game.states.at(-1), capture=before.board[played.move.to]||played.move.capture!==undefined;
  game.states.push(played.state);game.moves.push(played.move);game.labels.push(played.label);game.keys.push(Chess.key(played.state));
  if(!interactive) return;
  if(Chess.inCheck(played.state)||capture)tone(true);else tone(false);
  game.result=Chess.status(played.state,game.keys);
  if(game.mode==='daily'&&game.result){
    dailyProgress.date=game.date;
    dailyProgress.result=game.result.winner==='w'?'Daily challenge won':game.result.winner==='b'?'Daily challenge lost':'Daily challenge drawn';
    save('daily',dailyProgress);
  }
  save('offline',game);selected=-1;viewed=null;resignArmed=false;render();queueBot();
}
function queueBot(){
  if(room||!game||game.mode==='local'||game.result||thinking||game.states.at(-1).turn===game.side) return;
  const state=game.states.at(-1), rating=game.rating, current=++epoch;
  const seed=game.mode==='daily'?game.date+'/'+game.labels.length:null;
  thinking=true;render();
  const done=choice=>{
    if(current!==epoch) return;
    thinking=false;
    const played=choice&&Chess.move(state,choice.from,choice.to,choice.promotion);
    if(played)commitLocal(played);else render();
  };
  const fallback=()=>setTimeout(()=>{if(current===epoch)done(Chess.bot(state,rating,seed?randomSeed(seed):Math.random));},90);
  try{
    if(!worker){
      const source=$('rules').textContent+'\n'+randomSeed.toString()+'\nself.onmessage=({data})=>self.postMessage(Chess.bot(data.state,data.rating,data.seed?randomSeed(data.seed):Math.random));';
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
    }
    worker.onmessage=e=>setTimeout(()=>done(e.data),150);
    worker.onerror=()=>{worker?.terminate();worker=null;fallback();};
    worker.postMessage({state,rating,seed});
  }catch{fallback();}
}
function viewData(){
  if(room) return {states:room.states,labels:room.labels,moves:room.plies,result:room.result};
  return game;
}
function canPlay(){
  if(pending||thinking||viewed!==null) return false;
  if(room) return !room.result&&room.white&&room.black&&room.side===room.state.turn;
  return game&&!game.result&&(game.mode==='local'||game.side===game.states.at(-1).turn);
}
function render(){
  const data=viewData();
  if(!data||$('match').hidden) return;
  const end=data.states.length-1, index=viewed??end, state=data.states[index], last=data.moves[index-1];
  const side=room?.side??game?.side??'w';
  $('match-title').textContent=room?'Online match':game.mode==='daily'?'Daily Challenge':game.mode==='local'?'Pass & Play':'Play a Bot';
  $('match-sub').textContent=Chess.variants[state.variant].label+(room?room.club?' · Rated club match':' · Casual room':game.mode==='local'?' · Same device':' · Bot '+game.rating+(game.mode==='daily'?' · '+game.date:''));
  const status=$('status');
  status.classList.toggle('end',Boolean(data.result)&&viewed===null);
  if(viewed!==null) status.textContent='Replay · Position '+index+' of '+end;
  else if(data.result) status.textContent=data.result.reason+' · '+(data.result.winner?sideName(data.result.winner)+' wins':'Draw');
  else if(room&&(!room.white||!room.black)) status.textContent='Waiting for '+(room.white?'Black':'White')+' to join';
  else if(thinking&&!room) status.textContent='Bot is thinking…';
  else status.textContent=sideName(state.turn)+' to move'+(Chess.inCheck(state)?' · Check':'');
  const names=room?{w:room.white||'Waiting for player',b:room.black||'Waiting for player'}:
    game.mode==='local'?{w:'White player',b:'Black player'}:{[side]:prefs.name,[side==='w'?'b':'w']:'Ridge Bot'};
  for(const [id,seat] of [['top-player',flipped?'w':'b'],['bottom-player',flipped?'b':'w']]){
    const element=$(id), active=seat===state.turn&&!data.result;
    element.classList.toggle('active',active);
    element.innerHTML='<span><strong>'+escapeText(names[seat])+'</strong> <span class="seat">· '+sideName(seat)+(room?.side===seat?' · You':'')+'</span></span><span class="turn-marker">'+(active?'●':'')+'</span>';
  }
  const info=$('room-info');info.hidden=!room;
  if(room){
    if(info.dataset.code!==room.code){
      info.dataset.code=room.code;
      info.innerHTML='<div class="row"><strong class="room-link">'+room.code+'</strong><div class="group">'+
        '<button class="text-button" id="copy-room">Copy code</button>'+
        (location.protocol.startsWith('http')?'<button class="text-button" id="copy-invite">Copy invite link</button>':'')+
        '</div></div><label class="field" id="invite-fallback" hidden>Invite link<input id="invite-address" readonly></label><p class="small" id="room-watch"></p>';
      $('copy-room').onclick=async()=>{
        try{await navigator.clipboard.writeText(room.code);$('match-note').textContent='Room code copied.';}
        catch{$('match-note').textContent='Share room code '+room.code+'.';}
      };
      const inviteButton=$('copy-invite');
      if(inviteButton) inviteButton.onclick=async()=>{
        const link=inviteLink(location.href,server,room);
        try{await navigator.clipboard.writeText(link);$('match-note').textContent='Invite link copied.';}
        catch{
          $('invite-fallback').hidden=false;
          $('invite-address').value=link;
          $('invite-address').select();
        }
      };
    }
    $('room-watch').textContent=(room.side?'':'Spectating · ')+room.watching+' watching';
  } else info.dataset.code='';
  drawBoard(state,last);
  renderHistory(data,index);
  $('replay-start').disabled=$('replay-prev').disabled=index===0;
  $('replay-end').disabled=$('replay-next').disabled=index===end;
  $('undo').hidden=Boolean(room)||game?.mode==='daily';
  $('undo').disabled=!game||game.labels.length===0;
  $('rematch').hidden=Boolean(room);
  $('resign').hidden=Boolean(data.result)||(room?!room.side||!room.white||!room.black:game.mode==='local');
  $('resign').textContent=resignArmed?'Confirm resignation':'Resign';
}
function drawBoard(state,last){
  const ring=state.variant==='circular';
  const focus=board.contains(document.activeElement)?Number(document.activeElement.dataset.square):-1;
  const targets=canPlay()&&selected>=0?new Set(Chess.legal(state,selected).map(m=>m.to)):new Set();
  const check=Chess.inCheck(state)?state.board.indexOf(state.turn+'k'):-1;
  board.classList.toggle('circular',ring);
  const fragment=document.createDocumentFragment();
  for(let order=0;order<64;order++){
    const i=ring?order:flipped?63-order:order;
    const x=i%(ring?16:8),y=Math.floor(i/(ring?16:8)),piece=state.board[i],cell=document.createElement('button');
    cell.type='button';cell.dataset.square=i;
    cell.className='sq'+((x+y)%2?' dark':'')+(i===selected?' selected':'')+(i===last?.from||i===last?.to?' last':'')+
      (targets.has(i)?' target':'')+(piece?' occupied':'')+(check===i?' check':'');
    const square=Chess.square(state,i), name=piece?sideName(piece[0])+' '+Chess.names[piece[1]].toLowerCase():'empty';
    cell.setAttribute('aria-label',square+' '+name);
    if(targets.has(i))cell.setAttribute('aria-label',square+' '+name+', legal move');
    cell.innerHTML=piece?glyph(piece):'';
    if(ring){
      const offset=flipped?8:0,start=(x+offset-4)*Math.PI/8, finish=start+Math.PI/8;
      const inner=10+y*9.6, outer=inner+9.6, mid=(inner+outer)/2, theta=(start+finish)/2;
      const p=(a,r)=>(50+Math.cos(a)*r).toFixed(3)+'% '+(50+Math.sin(a)*r).toFixed(3)+'%';
      const angles=Array.from({length:7},(_,j)=>start+(finish-start)*j/6);
      cell.style.setProperty('--wedge','polygon('+angles.map(a=>p(a,outer)).concat(angles.slice().reverse().map(a=>p(a,inner))).join(',')+')');
      const [cx,cy]=p(theta,mid).split(' ');cell.style.setProperty('--x',cx);cell.style.setProperty('--y',cy);
      if(!piece&&!targets.has(i))cell.innerHTML='<span class="ring-label">'+square+'</span>';
    } else {
      if(order%8===0)cell.innerHTML+='<span class="coordinate">'+square[1]+'</span>';
      if(order>=56)cell.innerHTML+='<span class="coordinate file">'+square[0]+'</span>';
    }
    fragment.append(cell);
  }
  if(ring){const badge=document.createElement('span');badge.className='ring-center';badge.textContent='♜';badge.setAttribute('aria-hidden','true');fragment.append(badge);}
  board.replaceChildren(fragment);
  if(focus>=0)board.querySelector('[data-square="'+focus+'"]')?.focus({preventScroll:true});
}
function renderHistory(data,index){
  const history=$('history');
  const moveButtons=data.labels.map((label,i)=>'<button data-ply="'+(i+1)+'" '+(index===i+1?'aria-current="true"':'')+'>'+escapeText(label)+'</button>');
  const markup=Array.from({length:Math.ceil(moveButtons.length/2)},(_,i)=>
    '<div class="history-line"><span class="count">'+(i+1)+'.</span>'+moveButtons[i*2]+(moveButtons[i*2+1]||'')+'</div>').join('');
  if(history.innerHTML!==markup && (markup||!history.querySelector('p'))){
    history.innerHTML=markup||'<p class="small">Moves appear here as you play.</p>';
    if(viewed===null) history.scrollTop=history.scrollHeight;
  }
}
function replay(index){
  const end=viewData().states.length-1;
  viewed=index>=end?null:Math.max(0,index);selected=-1;render();
}
$('history').onclick=e=>{const ply=e.target.closest('[data-ply]')?.dataset.ply;if(ply)replay(Number(ply));};
$('replay-start').onclick=()=>replay(0);$('replay-prev').onclick=()=>replay((viewed??viewData().labels.length)-1);
$('replay-next').onclick=()=>replay((viewed??viewData().labels.length)+1);$('replay-end').onclick=()=>replay(viewData().labels.length);
$('flip').onclick=()=>{flipped=!flipped;render();};
board.addEventListener('keydown',e=>{
  const sq=e.target.closest('[data-square]');
  if(!sq||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const i=Number(sq.dataset.square), ring=board.classList.contains('circular'), w=ring?16:8;
  const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
  const dir=!ring&&flipped?-1:1, x=i%w+dx*dir,y=Math.floor(i/w)+dy*dir;
  if(y>=0&&y<64/w&&(ring||x>=0&&x<w)) board.querySelector('[data-square="'+(y*w+(x+w)%w)+'"]')?.focus();
});
board.onclick=e=>{
  const square=e.target.closest('[data-square]');if(!square||!canPlay())return;
  unlockSound();
  const i=Number(square.dataset.square), state=viewData().states.at(-1);
  if(i===selected){selected=-1;render();return;}
  const possible=selected<0?[]:Chess.legal(state,selected).filter(m=>m.to===i);
  if(possible.length){
    const from=selected;
    if(possible[0].promotion){
      openDialog('Promote pawn','<div class="promotion">'+possible.map(m=>'<button class="secondary" data-promotion="'+m.promotion+'" aria-label="'+Chess.names[m.promotion]+'">'+glyph(state.turn+m.promotion)+'</button>').join('')+'</div>');
      $('dialog-body').onclick=e=>{
        const choice=e.target.closest('[data-promotion]');
        if(choice){closeDialog();play(from,i,choice.dataset.promotion);}
      };
    }else play(from,i);
    return;
  }
  selected=state.board[i]?.[0]===state.turn?i:-1;render();
};
function play(from,to,promotion){
  if(!canPlay()) return;
  if(room){roomAction('move',{from,to,promotion});return;}
  const played=Chess.move(game.states.at(-1),from,to,promotion);
  if(played) commitLocal(played);
}
$('undo').onclick=()=>{
  if(!game||room||!game.labels.length||game.mode==='daily')return;
  stopBot();
  const removed=game.mode==='local'||game.states.at(-1).turn!==game.side?1:Math.min(2,game.labels.length);
  game.states.splice(-removed);game.moves.splice(-removed);game.labels.splice(-removed);game.keys.splice(-removed);
  game.result=null;viewed=null;selected=-1;save('offline',game);render();queueBot();
};
$('rematch').onclick=()=>{if(game&&!room)startLocal(game.mode,game.variant,game.rating,game.side);};
$('resign').onclick=()=>{
  if(!resignArmed){resignArmed=true;render();return;}
  if(room){roomAction('resign');return;}
  stopBot();
  game.result={reason:'Resignation',winner:game.side==='w'?'b':'w'};
  if(game.mode==='daily'){save('daily',Object.assign(dailyProgress,{date:game.date,result:'Daily challenge lost'}));}
  save('offline',game);selected=-1;viewed=null;resignArmed=false;render();
};
function normalizeServer(value){
  let url;
  try{url=new URL(value.trim());}catch{throw Error('Enter the room server URL.');}
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  const sameOrigin=url.origin===location.origin;
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&(loopback||sameOrigin)))
    throw Error('Use the HTTPS address of the room server.');
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/') throw Error('Use the server’s base URL without a path.');
  return url.origin;
}
function useServer(value){
  const next=normalizeServer(value);
  if(room&&server!==next)leaveRoom();
  server=next;save('server',server);clubCode=load('clubs',{})[server]||'';
}
async function request(base,path,body,token){
  if(!base)throw Error('Enter the room server URL.');
  const headers={};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(token)headers.Authorization='Bearer '+token;
  let response, data;
  try{
    response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(7500)});
    data=await response.json();
  }catch{throw Error('Couldn’t reach the Rookridge room server. Check its URL and allowed site origin.');}
  if(!response.ok)throw Object.assign(Error(data.error||'The room server returned an error.'),{status:response.status});
  return data;
}
async function api(path,body){
  const base=server;
  normalizeServer(base);
  const getToken=async()=>{
    const profile=await request(base,'/api/profile',{name:prefs.name});
    apiCache[base]=profile.token;save('tokens',apiCache);
    return profile.token;
  };
  let token=apiCache[base]||await getToken();
  try{return await request(base,path,body,token);}
  catch(err){
    if(err.status!==401)throw err;
    token=await getToken();return request(base,path,body,token);
  }
}
function serverField(address=server){
  return '<label class="field">Room server URL<input id="server-url" type="url" placeholder="https://your-room-server.example" value="'+escapeText(address)+'"></label>'+(!address?'<p class="small">Online play needs the shared room server. Use the same server URL as your friends.</p>':'');
}
async function formAction(form,effect){
  const feedback=$('online-feedback');
  const buttons=Array.from(form.querySelectorAll('button'));
  buttons.forEach(button=>button.disabled=true);
  feedback.textContent='Connecting…';
  try{
    const address=$('server-url').value.trim();
    if(!address) throw Error('Online rooms need a running Rookridge server. Open the hosted game or connect one in Connection settings.');
    useServer(address);
    await effect();
    feedback.textContent='';
  }catch(err){feedback.textContent=err.message;}
  finally{buttons.forEach(button=>button.disabled=false);}
}
const validCode=value=>/^[A-HJ-NP-Z2-9]{7}$/.test(value??'');
const roomCode=value=>value.trim().toUpperCase().replace(/^(\d{3})\s*-?\s*([A-Z]{3})$/,'$1-$2');
const validRoomCode=value=>/^\d{3}-[A-Z]{3}$/.test(value)||validCode(value);
function inviteLink(page,address,room){
  const link=new URL(page);
  link.search='';link.hash='';
  link.searchParams.set('room',room.code);
  if(address!==link.origin) link.searchParams.set('server',address);
  if(room.club) link.searchParams.set('club',room.club);
  return link.href;
}
function readInvite(page){
  const url=new URL(page);
  const code=roomCode(url.searchParams.get('room')||'');
  if(!validRoomCode(code)) return null;
  const club=url.searchParams.get('club')?.toUpperCase();
  let address='';
  try{address=normalizeServer(url.searchParams.get('server')||url.origin);}catch{}
  return {code,address,club:validCode(club)?club:null};
}
function online(invite=null){
  const playerName=load('online-name',prefs.name==='Player'?'':prefs.name);
  openDialog(invite?'Join a room':'Play online','<form class="stack" id="online-form">'+
    '<label class="field">Your display name<input id="online-name" value="'+escapeText(playerName)+'" maxlength="24" placeholder="Choose a nickname to play" autocomplete="off"></label>'+
    '<details><summary>Connection settings</summary>'+serverField(invite?.address||server)+'</details>'+
    (invite?'':'<div class="detail stack"><label class="field">Host variant<select id="host-variant">'+variantOptions('classic')+'</select></label>'+
    '<label class="field">Club code for rated games <input id="rated-club" maxlength="7" placeholder="Optional" value="'+escapeText(clubCode)+'" autocomplete="off"></label>'+
    '<label class="field">Play as<select id="host-side"><option value="random">Random</option><option value="w">White</option><option value="b">Black</option></select></label>'+
    '<button class="primary" value="host">Create room</button></div>')+
    '<div class="detail stack"><label class="field">Room code<input id="join-code" placeholder="123-ABC" maxlength="9" autocomplete="off" autocapitalize="characters" value="'+escapeText(invite?.code||load('last-room',{}).code||'')+'"></label>'+
    (invite?.club?'<p class="small">Joining this rated match also joins its friend club.</p>':'')+
    '<div class="group"><button class="secondary" value="join">Join match</button><button class="secondary" value="watch">Spectate</button></div></div>'+
    '<p class="feedback small" id="online-feedback" role="status"></p></form>');
  $('online-form').onsubmit=e=>{
    e.preventDefault();
    const action=e.submitter?.value||'join';
    formAction(e.currentTarget,async()=>{
      const name=$('online-name').value.trim();
      if(action!=='watch'&&!name){
        $('online-name').focus();
        throw Error('Choose a display name before you play.');
      }
      let next;
      if(action==='host'){
        next=await api('/api/rooms',{name,side:$('host-side').value,variant:$('host-variant').value,club:$('rated-club').value.trim().toUpperCase()});
      }else{
        const code=roomCode($('join-code').value);
        if(!validRoomCode(code))throw Error('Enter a room code like 123-ABC.');
        const inviteClub=invite?.code===code&&invite.address===server?invite.club:null;
        next=await api('/api/rooms/'+code+'/join',{name,watch:action==='watch',inviteClub});
        if(next.side&&next.club&&inviteClub===next.club){
          clubCode=next.club;save('clubs',{...load('clubs',{}),[server]:clubCode});
        }
      }
      if(action!=='watch') save('online-name',name);
      openRoom(next);
    });
  };
}
function openRoom(next){
  leaveRoom();stopBot();closeDialog();selected=-1;viewed=null;resignArmed=false;
  flipped=next.side==='b';$('match-note').textContent='';
  installRoom(next);setHome(false);render();
  save('last-room',{code:next.code});
  schedulePoll(next.code);
}
function installRoom(next){
  if(room&&next.version<room.version) return;
  const changed=!room||next.version!==room.version;
  if(!room||room.labels.length!==next.labels.length){
    next.states=[Chess.initial(next.state.variant)];
    for(const m of next.plies) next.states.push(Chess.apply(next.states.at(-1),m));
  } else next.states=room.states;
  room=next;
  if(changed){selected=-1;resignArmed=false;}
  render();
}
function schedulePoll(code){
  clearTimeout(poll);
  poll=setTimeout(async()=>{
    if(room?.code!==code)return;
    const base=server;
    try{
      const next=await api('/api/rooms/'+code);
      if(room?.code===code&&base===server && !pending){
        if($('match-note').dataset.network==='failed'){
          $('match-note').dataset.network='';$('match-note').textContent='';
        }
        const changed=next.version!==room.version;
        if(changed||next.watching!==room.watching)installRoom(next);
      }
    }catch(err){
      if(room?.code===code&&base===server){
        $('match-note').dataset.network='failed';$('match-note').textContent=err.message+' Retrying…';
      }
    }
    if(room?.code===code&&base===server)schedulePoll(code);
  },850);
}
async function roomAction(action,body={}){
  if(!room||pending)return;
  const code=room.code,version=room.version;
  pending=true;render();$('match-note').textContent='';
  try{
    const next=await api('/api/rooms/'+code+'/'+action,{...body,version});
    if(room?.code===code){if(action==='move')tone(Boolean(room.state.board[body.to]));installRoom(next);}
  }catch(err){
    if(room?.code===code) $('match-note').textContent=err.message;
  }finally{
    if(room?.code===code){pending=false;render();}
  }
}
function clubs(){
  openDialog('Friend standings','<form class="stack" id="club-form">'+serverField()+
    '<label class="field">Existing club code<input id="club-code" maxlength="7" autocomplete="off" autocapitalize="characters" value="'+escapeText(clubCode)+'"></label>'+
    '<div class="group"><button class="primary" value="join">Join / view club</button></div><div class="divider"></div>'+
    '<label class="field">New club name<input id="club-name" maxlength="24" placeholder="e.g. Ridge regulars" autocomplete="off"></label>'+
    '<div class="group"><button class="secondary" value="create">Create club</button></div>'+
    '<p class="feedback small" id="online-feedback" role="status"></p></form>');
  $('club-form').onsubmit=e=>{
    e.preventDefault();
    const action=e.submitter?.value||'join';
    formAction(e.currentTarget,async()=>{
      let club;
      if(action==='create'){
        const name=$('club-name').value.trim();if(!name)throw Error('Enter a name for your club.');
        club=await api('/api/clubs',{name});
      }else{
        const code=$('club-code').value.trim().toUpperCase();
        if(!/^[A-HJ-NP-Z2-9]{7}$/.test(code)) throw Error('Enter your seven-character club code.');
        club=await api('/api/clubs/'+code+'/join',{});
      }
      clubCode=club.code;save('clubs',{...load('clubs',{}),[server]:clubCode});showClub(club);
    });
  };
}
function showClub(club){
  openDialog(club.name,'<div class="stack"><div class="row"><div><strong class="room-link">'+club.code+'</strong><p class="small">Friends can use this code to join. Finished rated rooms update the standings.</p></div>'+
    '<button class="secondary" id="club-copy">Copy code</button></div>'+
    '<div class="table-wrap"><table><thead><tr><th scope="col">Player</th><th scope="col">Elo</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th></tr></thead><tbody>'+
    club.players.map(p=>'<tr><td>'+escapeText(p.name)+'</td><td>'+p.rating+'</td><td>'+p.wins+'</td><td>'+p.draws+'</td><td>'+p.losses+'</td></tr>').join('')+
    '</tbody></table></div><div class="group"><button class="primary" id="club-host">Set up rated room</button><button class="secondary" id="club-switch">Switch club</button></div><p id="club-note" class="small" role="status"></p></div>');
  $('club-host').onclick=()=>online();$('club-switch').onclick=clubs;
  $('club-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(club.code);$('club-note').textContent='Club code copied.';}
    catch{$('club-note').textContent='Share club code '+club.code+'.';}
  };
}
for(const button of document.querySelectorAll('[data-menu]')){
  button.onclick=()=>{
    $('dialog-body').onclick=null;
    const menu=button.dataset.menu;
    if(menu==='bot'||menu==='local')setup(menu);
    else if(menu==='variant')setup(menu,'diagonal');
    else if(menu==='custom')customize();
    else if(menu==='online')online();
    else clubs();
  };
}
$('download').onclick=()=>{
  if(location.protocol==='file:')$('download').href=location.href;
};
applyPalette();setHome(true);landscape($('landscape'));
const incomingInvite=location.href?readInvite(location.href):null;
if(incomingInvite) online(incomingInvite);
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>landscape($('landscape')),100);});

'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Chess = require('./engine.js');
const port = Number(process.env.PORT || 8787);
const dataFile = path.resolve(process.env.ROOKRIDGE_DATA || 'rookridge-data.json');
const origin = process.env.ROOKRIDGE_ORIGIN || '';
const db = fs.existsSync(dataFile)
  ? JSON.parse(fs.readFileSync(dataFile,'utf8'))
  : {users:{},rooms:{},clubs:{}};
const viewers = new Map();
const html = fs.readFileSync(path.join(__dirname,'index.html'));
const idleLimit=30*24*60*60*1000;
const secret=()=>crypto.randomBytes(24).toString('hex');
const nickname=value=>String(value??'').trim().replace(/\s+/g,' ').slice(0,24)||'Guest';
function codeFor(collection){
  let code;
  do {code=Array.from(crypto.randomBytes(7),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');}
  while(Object.hasOwn(collection,code));
  return code;
}
function get(collection,code){
  const key=String(code??'').trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{7}$/.test(key) ? collection[key] : undefined;
}
function save(){
  fs.mkdirSync(path.dirname(dataFile),{recursive:true});
  fs.writeFileSync(dataFile+'.tmp',JSON.stringify(db),{mode:0o600});
  fs.renameSync(dataFile+'.tmp',dataFile);
}
function cleanRooms(){
  const now=Date.now();
  for(const [code,room] of Object.entries(db.rooms)){
    if(now-room.updated>idleLimit){delete db.rooms[code];viewers.delete(code);}
  }
}
const error=(message,status=400)=>Object.assign(new Error(message),{status});
function identity(req){
  const token=(req.headers.authorization||'').replace(/^Bearer /,'');
  if(!/^[a-f0-9]{48}$/.test(token)||!db.users[token]) throw error('Reconnect your player profile.',401);
  return db.users[token];
}
const member=(club,user)=>club && Object.hasOwn(club.players,user.id);
function playerName(value){
  if(typeof value!=='string'||!value.trim())throw error('Choose a display name before you play.');
  return nickname(value);
}
function renamePlayer(user,name){
  user.name=name;
  for(const club of Object.values(db.clubs)) if(member(club,user)) club.players[user.id].name=name;
}
function addClubPlayer(club,user){
  if(Object.keys(club.players).length>=200)throw error('This club is full.');
  club.players[user.id]={name:user.name,rating:1200,played:0,wins:0,draws:0,losses:0};
}
function clubView(club){
  return {code:club.code,name:club.name,players:Object.values(club.players).sort((a,b)=>b.rating-a.rating||b.wins-a.wins||a.name.localeCompare(b.name))};
}
function roomView(room,user){
  const presence=viewers.get(room.code)||new Map(), now=Date.now();
  for(const [id,seen] of presence) if(now-seen>10000) presence.delete(id);
  const side=room.white?.id===user.id?'w':room.black?.id===user.id?'b':null;
  if(!side) presence.set(user.id,now);
  viewers.set(room.code,presence);
  return {code:room.code,white:room.white?.name||null,black:room.black?.name||null,side,state:room.state,
    labels:room.labels,plies:room.plies,last:room.last,result:room.result,club:room.club,version:room.version,watching:presence.size};
}
function finish(room,result){
  room.result=result;
  const club=room.club&&db.clubs[room.club];
  if(!club||!room.black) return;
  const w=club.players[room.white.id], b=club.players[room.black.id];
  const score=result.winner==='w'?1:result.winner==='b'?0:0.5;
  const delta=Math.round(32*(score-1/(1+10**((b.rating-w.rating)/400))));
  w.rating+=delta;b.rating-=delta;
  for(const [player,outcome] of [[w,score],[b,1-score]]){
    player.played++;if(outcome===1)player.wins++;else if(outcome===0)player.losses++;else player.draws++;
  }
}
async function bodyOf(req){
  let size=0, body='';
  for await(const chunk of req){
    size+=chunk.length;
    if(size>8192) throw error('Request too large.',413);
    body+=chunk;
  }
  try {
    const parsed=JSON.parse(body||'{}');
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw Error();
    return parsed;
  } catch {throw error('Invalid request.');}
}
async function handle(req,res){
  const send=(data,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  if(origin && req.headers.origin===origin) res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
    res.writeHead(204);res.end();return;
  }
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/index.html')){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
  }
  if(req.method==='GET'&&url.pathname==='/api/health') return send({service:'Rookridge'});
  const body=req.method==='POST' ? await bodyOf(req) : {};
  if(req.method==='POST'&&url.pathname==='/api/profile'){
    const token=secret();
    db.users[token]={id:crypto.randomBytes(12).toString('hex'),name:nickname(body.name)};
    save();return send({token});
  }
  const user=identity(req);
  if(req.method==='POST'&&url.pathname==='/api/profile/name'){
    renamePlayer(user,nickname(body.name));
    save();return send({name:user.name});
  }
  if(req.method==='POST'&&url.pathname==='/api/clubs'){
    const code=codeFor(db.clubs), club={code,name:nickname(body.name),players:{}};
    db.clubs[code]=club;
    addClubPlayer(club,user);
    save();return send(clubView(club));
  }
  const clubMatch=url.pathname.match(/^\/api\/clubs\/([A-Z2-9]{7})(\/join)?$/);
  if(clubMatch){
    const club=get(db.clubs,clubMatch[1]);
    if(!club) throw error('Club code not found.',404);
    if(req.method==='POST'&&clubMatch[2]){
      if(!member(club,user)){
        addClubPlayer(club,user);
        save();
      }
      return send(clubView(club));
    }
    if(req.method==='GET'&&!clubMatch[2]&&member(club,user)) return send(clubView(club));
    throw error('Join this club with its code first.',403);
  }
  if(req.method==='POST'&&url.pathname==='/api/rooms'){
    const name=playerName(body.name);
    if(!Object.hasOwn(Chess.variants,body.variant??'')) throw error('Choose a chess variant.');
    const club=body.club ? get(db.clubs,body.club) : null;
    if(body.club&&!member(club,user)) throw error('Join the club before hosting a rated room.',403);
    cleanRooms();
    const choice=body.side??'w';
    if(!['w','b','random'].includes(choice))throw error('Choose White, Black, or Random.');
    const side=choice==='random'?['w','b'][crypto.randomInt(2)]:choice;
    let code;
    do {
      const digits=String(crypto.randomInt(1000)).padStart(3,'0');
      const letters=Array.from({length:3},()=>String.fromCharCode(65+crypto.randomInt(26))).join('');
      code=digits+'-'+letters;
    }while(Object.hasOwn(db.rooms,code));
    const state=Chess.initial(body.variant);
    renamePlayer(user,name);
    const room={code,state,white:side==='w'?{...user}:null,black:side==='b'?{...user}:null,club:club?.code||null,labels:[],plies:[],keys:[Chess.key(state)],last:null,result:null,version:0,updated:Date.now()};
    db.rooms[code]=room;save();return send(roomView(room,user));
  }
  const roomMatch=url.pathname.match(/^\/api\/rooms\/([0-9]{3}-[A-Z]{3}|[A-Z2-9]{7})(?:\/(join|move|resign))?$/);
  if(!roomMatch) throw error('Route not found.',404);
  const room=db.rooms[roomMatch[1]], action=roomMatch[2];
  if(!room) throw error('Room code not found.',404);
  if(req.method==='GET'&&!action) return send(roomView(room,user));
  if(req.method!=='POST') throw error('Route not found.',404);
  const side=room.white?.id===user.id?'w':room.black?.id===user.id?'b':null;
  if(action==='join'){
    if(body.watch===true) return send(roomView(room,user));
    const name=playerName(body.name);
    const seat=side ? (side==='w'?'white':'black') : room.white?'black':'white';
    if(side){
      if(room[seat].name===name&&user.name===name) return send(roomView(room,user));
    }else{
      if(room[seat]) throw error('Both seats are occupied. Join as a spectator.');
      const club=room.club&&db.clubs[room.club];
      if(club&&!member(club,user)){
        if(body.inviteClub!==room.club) throw error('Join the matching friend club before taking a seat.',403);
        addClubPlayer(club,user);
      }
    }
    renamePlayer(user,name);
    room[seat]={...user};
  } else if(action==='move'||action==='resign'){
    if(!side||!room.white||!room.black) throw error('Only seated players in a started match can act.',403);
    if(room.result) throw error('This match has ended.');
    if(body.version!==room.version) throw error('The room changed. Try again.',409);
    if(action==='move'){
      if(room.state.turn!==side) throw error('It is the other player’s turn.',409);
      if(!Number.isInteger(body.from)||!Number.isInteger(body.to)) throw error('Choose a legal square.');
      const turn=Chess.move(room.state,body.from,body.to,body.promotion);
      if(!turn) throw error('That move is illegal.');
      room.state=turn.state;room.labels.push(turn.label);room.plies.push(turn.move);room.keys.push(Chess.key(turn.state));room.last=turn.move;
      const result=Chess.status(room.state,room.keys);
      if(result)finish(room,result);
    } else finish(room,{winner:side==='w'?'b':'w',reason:'Resignation'});
  } else throw error('Route not found.',404);
  room.updated=Date.now();room.version++;save();return send(roomView(room,user));
}
http.createServer((req,res)=>{
  handle(req,res).catch(err=>{
    if(!err.status) console.error(err);
    if(!res.headersSent) res.writeHead(err.status||500,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:err.status?err.message:'Server error.'}));
  });
}).listen(port,()=>console.log('Rookridge listening on port '+port));

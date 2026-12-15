/* Rookridge rules and offline opponent. Shared by the page and room server. */
const Chess = (() => {
  const variants = {
    classic: {label:'Classic', description:'Standard chess with castling, en passant, and promotion.'},
    diagonal: {label:'Diagonal', description:'Pawns step one square diagonally forward and capture straight ahead. Castling is available. Each back rank starts with its bishops swapped with its knights.'},
    circular: {label:'Circular', description:'Play on a four-ring board. Files wrap around the circle. Each army sends pawns in both directions. Pawns promote at the opposing back rank. Castling and en passant are disabled.'}
  };
  const names = {p:'Pawn', n:'Knight', b:'Bishop', r:'Rook', q:'Queen', k:'King'};
  const back = 'rnbqkbnr';
  const pieces = 'qrbn';
  const orth = [[1,0],[-1,0],[0,1],[0,-1]];
  const diag = [[1,1],[-1,1],[1,-1],[-1,-1]];
  const all = [...orth,...diag];
  const knights = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
  const opposite = color => color === 'w' ? 'b' : 'w';
  const at = (state,x,y) => {
    if (state.variant === 'circular') x = (x+32)%16;
    const width = state.variant === 'circular' ? 16 : 8;
    return x>=0 && x<width && y>=0 && y<64/width ? y*width+x : -1;
  };
  const xy = (state,i) => state.variant === 'circular' ? [i%16,i>>4] : [i%8,i>>3];
  function initial(variant='classic') {
    if (!Object.hasOwn(variants,variant)) throw Error('Unknown variant.');
    const board = Array(64).fill('');
    if (variant === 'circular') {
      for(let y=0;y<4;y++) {
        board[y*16]='w'+back[y];
        board[y*16+15]='w'+back[y+4];
        board[y*16+8]='b'+back[y];
        board[y*16+7]='b'+back[y+4];
        board[y*16+1]='wp+';
        board[y*16+14]='wp-';
        board[y*16+9]='bp+';
        board[y*16+6]='bp-';
      }
    } else {
      const rank = variant==='diagonal' ? 'rbnqknbr' : back;
      for(let x=0;x<8;x++) {
        board[x]='b'+rank[x]; board[8+x]='bp';
        board[48+x]='wp'; board[56+x]='w'+rank[x];
      }
    }
    return {variant,board,turn:'w',rights:variant==='circular' ? '' : 'KQkq',ep:-1,half:0};
  }
  function pawnSteps(state,piece) {
    if(state.variant==='circular'){
      const d=piece[2]==='+' ? 1 : -1;
      return {quiet:[[d,0]],hit:[[d,1],[d,-1]]};
    }
    const d=piece[0]==='w' ? -1 : 1;
    return state.variant==='diagonal' ? {quiet:[[-1,d],[1,d]],hit:[[0,d]]}
      : {quiet:[[0,d]],hit:[[-1,d],[1,d]]};
  }
  function attacked(state,target,by) {
    if(target<0) return false;
    const {board}=state, [x,y]=xy(state,target);
    for(const [vector,types] of [[knights,'n'],[all,'k'],[orth,'rq'],[diag,'bq']]){
      for(const [dx,dy] of vector){
        const reach=types.length===1 ? 1 : 15;
        for(let step=1;step<=reach;step++){
          const i=at(state,x+dx*step,y+dy*step);
          if(i<0 || i===target) break;
          const p=board[i];
          if(p){ if(p[0]===by && types.includes(p[1])) return true; break; }
        }
      }
    }
    const pawnTypes=state.variant==='circular' ? [by+'p+',by+'p-'] : [by+'p'];
    for(const p of pawnTypes) for(const [dx,dy] of pawnSteps(state,p).hit){
      if(board[at(state,x-dx,y-dy)]===p) return true;
    }
    return false;
  }
  function inCheck(state,side=state.turn){return attacked(state,state.board.indexOf(side+'k'),opposite(side));}
  function pseudo(state,only=-1) {
    const {board,turn,variant}=state, moves=[];
    for(let i=0;i<64;i++){
      const p=board[i];
      if((only!==-1 && only!==i)||!p||p[0]!==turn) continue;
      const [x,y]=xy(state,i), type=p[1];
      const add=(to,extra={})=>moves.push({from:i,to,...extra});
      if(type==='p'){
        const {quiet,hit}=pawnSteps(state,p);
        const addPawn=(to,extra={})=>{
          const [file,rank]=xy(state,to);
          const goal=variant==='circular' ? file === (turn==='w' ? (p[2]==='+' ? 7 : 8) : (p[2]==='+' ? 15 : 0))
            : rank===(turn==='w' ? 0 : 7);
          if(goal) for(const promotion of pieces) add(to,{...extra,promotion});
          else add(to,extra);
        };
        for(const [dx,dy] of quiet){
          const to=at(state,x+dx,y+dy);
          if(to<0||board[to]) continue;
          addPawn(to);
          const home=turn==='w' ? 6 : 1;
          if(variant==='classic'&&y===home&&!board[at(state,x,y+2*dy)]) add(at(state,x,y+2*dy),{epSquare:to});
        }
        for(const [dx,dy] of hit){
          const to=at(state,x+dx,y+dy);
          if(to<0) continue;
          if(board[to]&&board[to][0]!==turn&&board[to][1]!=='k') addPawn(to);
          else if(variant==='classic' && to===state.ep && !board[to] && board[at(state,x+dx,y)]===opposite(turn)+'p')
            add(to,{capture:at(state,x+dx,y)});
        }
        continue;
      }
      const vectors={k:all,q:all,r:orth,b:diag,n:knights}[type], single='kn'.includes(type), seen=new Set();
      for(const [dx,dy] of vectors) for(let step=1;step<=(single ? 1 : 15);step++){
        const to=at(state,x+dx*step,y+dy*step);
        if(to<0||to===i||board[to]?.[0]===turn) break;
        if(board[to]?.[1]!=='k'&&!seen.has(to)){add(to);seen.add(to);}
        if(board[to]) break;
      }
      if(type!=='k'||variant==='circular'||x!==4||y!==(turn==='w'?7:0)||inCheck(state)) continue;
      for(const side of [1,-1]){
        const right=turn==='w'?(side===1?'K':'Q'):(side===1?'k':'q');
        const rook=at(state,side===1?7:0,y);
        const clear=side===1?[5,6]:[1,2,3];
        const through=at(state,x+side,y);
        if(state.rights.includes(right)&&board[rook]===turn+'r'&&clear.every(file=>!board[at(state,file,y)])
          && !inCheck(apply(state,{from:i,to:through}),turn))
          add(at(state,x+2*side,y),{rook,rookTo:through});
      }
    }
    return moves;
  }
  function apply(state,m) {
    const board=state.board.slice(), p=board[m.from], victim=board[m.to];
    let {rights}=state;
    board[m.from]='';
    if(m.capture!==undefined) board[m.capture]='';
    board[m.to]=m.promotion ? p[0]+m.promotion : p;
    if(m.rook!==undefined){board[m.rookTo]=board[m.rook];board[m.rook]='';}
    if(rights){
      if(p[1]==='k') rights=rights.replace(p[0]==='w'?/[KQ]/g:/[kq]/g,'');
      const corners={0:'q',7:'k',56:'Q',63:'K'};
      for(const sq of [m.from,m.to]) if(corners[sq]) rights=rights.replace(corners[sq],'');
    }
    return {variant:state.variant,board,turn:opposite(state.turn),rights,ep:m.epSquare??-1,
      half:p[1]==='p'||victim ? 0 : state.half+1};
  }
  function legal(state,from=-1){return pseudo(state,from).filter(m=>!inCheck(apply(state,m),state.turn));}
  function key(state){
    const ep=state.ep!==-1&&legal(state).some(m=>m.capture!==undefined) ? state.ep : -1;
    return state.board.map(p=>p||'.').join(',')+'/'+state.turn+'/'+state.rights+'/'+ep;
  }
  function status(state,history=[],moves=legal(state)){
    if(!moves.length) return inCheck(state) ? {reason:'Checkmate',winner:opposite(state.turn)} : {reason:'Stalemate',winner:null};
    if(state.half>=100) return {reason:'50-move draw',winner:null};
    if(history.filter(k=>k===key(state)).length>=3) return {reason:'Threefold repetition',winner:null};
    const remaining=state.board.map((p,i)=>[p[1],i]).filter(([p])=>p&&p!=='k');
    if(remaining.length===0 || (state.variant==='classic' && (remaining.length===1&&'bn'.includes(remaining[0][0])
       || remaining.every(([p,i])=>p==='b'&&((i%8+(i>>3))%2)===((remaining[0][1]%8+(remaining[0][1]>>3))%2)))))
      return {reason:'Insufficient material',winner:null};
    return null;
  }
  function square(state,i){const [x,y]=xy(state,i);return String.fromCharCode(97+x)+(state.variant==='circular'?y+1:8-y);}
  function notation(state,m,moves,next){
    let label;
    if(m.rook!==undefined) label=m.to>m.from?'O-O':'O-O-O';
    else if(state.variant==='circular'||state.variant==='diagonal'){
      label=square(state,m.from)+(state.board[m.to]?'×':'–')+square(state,m.to);
    } else {
      const type=state.board[m.from][1], capture=Boolean(state.board[m.to]||m.capture!==undefined);
      const peers=moves.filter(x=>x.from!==m.from&&x.to===m.to&&state.board[x.from][1]===type);
      const origin=square(state,m.from);
      let prefix=type==='p'?(capture?origin[0]:''):type.toUpperCase();
      if(type!=='p'&&peers.length){
        prefix+=peers.every(x=>x.from%8!==m.from%8)?origin[0]:peers.every(x=>(x.from>>3)!==(m.from>>3))?origin[1]:origin;
      }
      label=prefix+(capture?'x':'')+square(state,m.to);
    }
    if(m.promotion) label+='='+m.promotion.toUpperCase();
    if(inCheck(next)) label+=legal(next).length?'+':'#';
    return label;
  }
  const value={p:100,n:320,b:335,r:505,q:920,k:0};
  function evaluate(state) {
    let score=0;
    const endgame=state.board.filter(p=>p&&'qrbn'.includes(p[1])).length<7;
    for(let i=0;i<64;i++){
      const p=state.board[i];
      if(!p) continue;
      const [x,y]=xy(state,i), white=p[0]==='w', type=p[1];
      const center=state.variant==='circular' ? 2-Math.abs(y-1.5) : 7-Math.abs(x-3.5)-Math.abs(y-3.5);
      const advance=state.variant==='circular' ? (p[2]==='+' ? (x-(white?1:9)+16)%16 : ((white?14:6)-x+16)%16) : white?6-y:y-1;
      const bonus=type==='p'?advance*9+center*2:type==='k'?(endgame?center*4:-center*3):center*({n:9,b:5,r:2,q:1}[type]);
      score+=(white?1:-1)*(value[type]+bonus);
    }
    return state.turn==='w'?score:-score;
  }
  function bot(state,rating=1200,random=Math.random) {
    const root=legal(state);
    if(!root.length) return null;
    const depth=1+Number(rating>=650)+Number(rating>=1350)+Number(rating>=2100)+Number(rating>=3000);
    const budget=180+Math.round((rating/3600)**3*46000);
    const noise=Math.max(0,(2000-rating)/1900)**2*430;
    let nodes=0, aborted=false, best=root[0];
    const jitter=new Map(root.map(m=>[m, random()*noise]));
    const priority=(s,m)=> (m.promotion?value[m.promotion]:0)+(s.board[m.to]?value[s.board[m.to][1]]*10-value[s.board[m.from][1]]:0);
    function search(s,d,alpha,beta,ply) {
      if(++nodes>budget){aborted=true;return 0;}
      if(d===0&&!inCheck(s)) return evaluate(s);
      const moves=legal(s);
      if(!moves.length) return inCheck(s)?-100000+ply:0;
      if(d===0) return evaluate(s);
      moves.sort((a,b)=>priority(s,b)-priority(s,a));
      for(const m of moves){
        const score=-search(apply(s,m),d-1,-beta,-alpha,ply+1);
        if(aborted) return 0;
        if(score>=beta) return score;
        alpha=Math.max(alpha,score);
      }
      return alpha;
    }
    for(let level=1;level<=depth;level++){
      let high=-Infinity, candidate=best;
      const ordered=[best,...root.filter(m=>m!==best).sort((a,b)=>priority(state,b)-priority(state,a))];
      for(const m of ordered){
        const offset=jitter.get(m);
        const score=-search(apply(state,m),level-1,-Infinity,-high+offset,1)+offset;
        if(aborted) break;
        if(score>high){high=score;candidate=m;}
      }
      if(aborted) break;
      best=candidate;
    }
    return best;
  }
  function move(state,from,to,promotion){
    const moves=legal(state);
    const chosen=moves.find(m=>m.from===from&&m.to===to&&m.promotion===(promotion||undefined));
    if(!chosen) return null;
    const next=apply(state,chosen);
    return {state:next,label:notation(state,chosen,moves,next),move:chosen};
  }
  return {initial,legal,apply,move,status,key,bot,variants,names,square,inCheck};
})();
if(typeof module!=='undefined') module.exports=Chess;

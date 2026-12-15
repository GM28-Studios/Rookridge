/* Original low-poly landscape, rendered once at the display size. */
function landscape(canvas){
  const ctx=canvas.getContext('2d');
  const w=canvas.width=Math.min(2000,Math.round(innerWidth*devicePixelRatio));
  const h=canvas.height=Math.min(1300,Math.round(innerHeight*devicePixelRatio));
  if(!w||!h) return;
  ctx.scale(w/1500,h/900);
  let seed=12847;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  function poly(points,fill){
    ctx.fillStyle=fill;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();ctx.fill();
  }
  function ellipse(x,y,rx,ry,fill){
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
  }
  let gradient=ctx.createLinearGradient(0,0,0,620);
  gradient.addColorStop(0,'#355463');gradient.addColorStop(.48,'#77989a');gradient.addColorStop(1,'#222f32');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1500,900);
  let glow=ctx.createRadialGradient(1190,136,6,1190,136,415);
  glow.addColorStop(0,'#f5cea875');glow.addColorStop(1,'#f4c98b00');
  ctx.fillStyle=glow;ctx.fillRect(0,0,1500,680);
  ellipse(1204,153,46,46,'#e6ca9b93');
  const ridges=[
    [235,88,'#405c6a'],[301,106,'#365564'],[360,89,'#2c4a55'],[410,57,'#233d43']
  ];
  for(const [height,amp,color] of ridges){
    const points=[[-40,900]];
    for(let x=-40;x<=1560;x+=50) points.push([x,height+Math.sin(x/185+height/39)*amp*.64+Math.sin(x/51)*amp*.13-random()*amp*.55]);
    points.push([1560,900]);poly(points,color);
  }
  for(let i=0;i<18;i++){
    const x=random()*1500,y=330+random()*160;
    const haze=ctx.createRadialGradient(x,y,0,x,y,165);
    haze.addColorStop(0,'#d9d0a511');haze.addColorStop(1,'#d9d0a500');
    ctx.save();ctx.translate(x,y);ctx.scale(1,.25);ctx.translate(-x,-y);
    ctx.fillStyle=haze;ctx.fillRect(x-165,y-165,330,330);ctx.restore();
  }
  poly([[0,483],[352,431],[601,453],[798,426],[1068,468],[1318,414],[1500,454],[1500,900],[0,900]],'#375341');
  function hill(y,amp,color,phase){
    const p=[[0,900]];
    for(let x=0;x<=1500;x+=50) p.push([x,y+Math.sin(x/175+phase)*amp+Math.sin(x/80)*amp*.18]);
    p.push([1500,900]);poly(p,color);
  }
  hill(515,52,'#496043',0);hill(590,68,'#3d553a',2);hill(721,77,'#314a35',4);hill(827,62,'#25392d',1);
  for(let i=0;i<220;i++){
    const x=random()*1540,y=483+random()*446,L=(y-460)/440;
    poly([[x,y],[x+15+random()*90*L,y-4-13*L],[x+23+random()*130*L,y+2],[x+random()*75*L,y+11*L]],random()>.48?'#9c9e6113':'#0f322621');
  }
  poly([[1500,540],[1320,525],[1144,576],[1010,633],[935,666],[814,758],[732,900],[918,900],[933,798],[1017,722],[1089,677],[1284,592],[1500,577]],'#a8a3785c');
  const trees=[];
  for(let i=0;i<490;i++){
    const x=random()*1540-20,y=447+random()*450;
    if(x>880&&x<1440&&y>545&&y<806) continue;
    trees.push([x,y,random()]);
  }
  trees.sort((a,b)=>a[1]-b[1]);
  function tree(x,y,k){
    const size=(6+(y-424)*.105)*(.63+k*.78);
    ellipse(x+size*.24,y+2,size*.43,size*.105,'#152a2477');
    poly([[x-2,y+1],[x+3,y+1],[x+2,y-size*.37]],'#43362c');
    if(k>.38){
      poly([[x,y-size],[x-size*.38,y-size*.11],[x+size*.39,y-size*.12]],'#203b31');
      poly([[x,y-size],[x-size*.38,y-size*.11],[x+size*.04,y-size*.26]],'#3e5940');
      poly([[x,y-size*1.08],[x-size*.28,y-size*.41],[x+size*.24,y-size*.42]],'#2b4a36');
    }else{
      poly([[x,y-size],[x+size*.36,y-size*.75],[x+size*.43,y-size*.48],[x+size*.25,y-size*.24],[x-size*.27,y-size*.27],[x-size*.42,y-size*.56],[x-size*.27,y-size*.88]],'#304a36');
      poly([[x,y-size],[x+size*.13,y-size*.55],[x-size*.27,y-size*.27],[x-size*.42,y-size*.56],[x-size*.27,y-size*.88]],'#4b6141');
    }
  }
  trees.filter(p=>p[1]<763).forEach(p=>tree(...p));
  // Stone chess terrace in perspective.
  const A=[958,631],B=[1285,579],D=[1014,813],E=[1455,722];
  function tile(u,v){return [(1-v)*(A[0]+(B[0]-A[0])*u)+v*(D[0]+(E[0]-D[0])*u),(1-v)*(A[1]+(B[1]-A[1])*u)+v*(D[1]+(E[1]-D[1])*u)];}
  poly([[946,626],[1288,571],[1473,714],[1035,834],[993,824]],'#1a2d2a80');
  poly([D,E,[1455,747],[1014,844]],'#424a40');
  poly([B,E,[1455,747],[1285,599]],'#6a6650');
  poly([A,B,E,D],'#847b59');
  for(let v=0;v<8;v++)for(let u=0;u<8;u++){
    const j=Math.floor(random()*15);
    poly([tile(u/8,v/8),tile((u+1)/8,v/8),tile((u+1)/8,(v+1)/8),tile(u/8,(v+1)/8)],
      (v+u)%2?'rgb('+(66+j)+','+(77+j)+','+(67+j)+')':'rgb('+(145+j)+','+(134+j)+','+(103+j)+')');
  }
  function piece(x,y,scale,type,light){
    const colors=light?['#b69a65','#e2c991','#806d4b','#f0d8a2']:['#3b524d','#698075','#243a38','#a6ae88'];
    const profile=type==='king'?[[0,1],[8,1],[14,.76],[26,.67],[32,.55],[48,.42],[84,.34],[90,.64],[101,.67],[105,.42],[115,.37],[118,.13]]:
      type==='rook'?[[0,1],[9,1],[15,.75],[24,.68],[33,.55],[71,.47],[82,.71],[105,.71]]:
      [[0,1],[8,1],[14,.75],[24,.62],[34,.50],[55,.42],[60,.62],[66,.60],[73,.35],[88,.49],[102,.36],[108,.05]];
    const r=28*scale;
    ellipse(x+19*scale,y+7*scale,43*scale,13*scale,'#14252277');
    for(let i=1;i<profile.length;i++){
      const [height,rad]=profile[i],[bottom,base]=profile[i-1];
      const yy=y-height*scale,yb=y-bottom*scale;
      const ring=(rr,level)=>[-1,-.53,.32,1].map((offset,j)=>[x+offset*rr*r,level+[0,.17,.19,0][j]*rr*r]);
      const top=ring(rad,yy), low=ring(base,yb);
      for(let j=0;j<3;j++) poly([top[j],top[j+1],low[j+1],low[j]],colors[j]);
      if(i===profile.length-1) ellipse(x,yy,rad*r,rad*r*.24,colors[3]);
    }
    if(type==='king'){
      const yy=y-117*scale;
      poly([[x-5*scale,yy],[x+5*scale,yy],[x+5*scale,yy-22*scale],[x-5*scale,yy-22*scale]],colors[1]);
      poly([[x-13*scale,yy-16*scale],[x+13*scale,yy-16*scale],[x+13*scale,yy-10*scale],[x-13*scale,yy-10*scale]],colors[3]);
    }
    if(type==='rook') for(const dx of [-15,0,15]) poly([[x+(dx-4)*scale,y-103*scale],[x+(dx+4)*scale,y-103*scale],[x+(dx+4)*scale,y-112*scale],[x+(dx-4)*scale,y-112*scale]],colors[1]);
  }
  piece(...tile(.49,.16),.62,'rook',false);
  piece(...tile(.77,.26),.76,'pawn',false);
  piece(...tile(.23,.39),.84,'pawn',true);
  piece(...tile(.64,.56),1.15,'king',true);
  piece(...tile(.86,.64),.9,'rook',false);
  trees.filter(p=>p[1]>=763).forEach(p=>tree(...p));
}

'use strict';
const fs=require('node:fs');
const path=require('node:path');
const read=(file,encoding='utf8')=>fs.readFileSync(path.join(__dirname,file),encoding);
const fonts=[['Barlow','barlow'],['RidgeSans','lato'],['ChessGlyph','chess']].map(([family,file])=>
  '@font-face{font-family:'+family+';font-display:swap;src:url(data:font/woff;base64,'+
  read('fonts/'+file+'.woff','base64')+') format("woff")}').join('\n');
const notices=['Barlow','Lato','DejaVu'].map(font=>read('fonts/'+font+'-LICENSE.txt')).join('\n');
const page=read('page.html')
  .replace('/*FONT*/',()=>'/* Embedded font notices\n'+notices.replace(/\*\//g,'* /')+'\n*/\n'+fonts)
  .replace('/*ENGINE*/',()=>read('engine.js'))
  .replace('/*SCENE*/',()=>read('scene.js'))
  .replace('/*APP*/',()=>read('app.js'));
fs.writeFileSync(path.join(__dirname,'index.html'),page);

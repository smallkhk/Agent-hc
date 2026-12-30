import {quad,rectify} from './screen.js';
import {indicators,durationSeconds,vector,pages,features,choose,evidence,tab,geometry} from './landmarks.js';
(()=>{
const $=id=>document.getElementById(id), video=document.querySelector('video'), canvas=document.createElement('canvas');
const ctx=canvas.getContext('2d',{willReadFrequently:true});
const steps=pages.map(([key,prompt],i)=>[key,i+1,prompt]);
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL('./ort/',location.href).href;
let inference;
function loadModel(){
  return inference??=ort.InferenceSession.create('./landmarks.onnx',{executionProviders:['wasm']})
    .catch(()=>{inference=null;throw Error('Could not load the page reader. Check your connection and try again.');});
}

let token=location.hash.slice(1),version=0,index=0,epoch=0,worker,started=false,ended=false,timer,posting=false;
const note=t=>$('note').textContent=t;
function speak(t){
  try{speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(t));}catch{}
}
async function post(action,body={}){
  const control=new AbortController(),timeout=setTimeout(()=>control.abort(),12000);
  try{
    const r=await fetch('./api/guided/'+action,{method:'POST',signal:control.signal,headers:{'x-check':token,'x-version':String(version),'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!r.ok)throw Error(({410:'Invitation expired or used. Request a new link.',423:'End the other Hand Cam first.',409:'Check out of sync. Request a fresh invitation.'})[r.status]||'Check unavailable. Please retry.');
    return await r.json();
  }finally{clearTimeout(timeout);}
}
// Only send tiny isolated public UI details from eligible steps, never a camera frame.
let sample=null;
function sampleRegions(boxes){
  if(!$('share').checked||!boxes.length||![1,2,4,7,9,16,18].includes(index))return;
  const strip=document.createElement('canvas');
  strip.width=192;strip.height=48;
  const out=strip.getContext('2d');
  out.fillStyle='#111';out.fillRect(0,0,192,48);
  for(const [i,b] of boxes.entries()){
    const w=b.x1-b.x0,h=b.y1-b.y0;
    if(w<4||h<4||w>h*16||b.x0<0||b.y0<0||b.x1>canvas.width||b.y1>canvas.height)return;
    const scale=Math.min(44/h,(192/boxes.length-4)/w);
    out.drawImage(canvas,b.x0,b.y0,w,h,i*192/boxes.length+2,24-h*scale/2,w*scale,h*scale);
  }
  const pixels=out.getImageData(0,0,192,48).data;
  let gray='';
  for(let i=0;i<pixels.length;i+=4)gray+=String.fromCharCode((pixels[i]+2*pixels[i+1]+pixels[i+2])>>2);
  sample={index,bytes:btoa(gray)};
  strip.width=0;
}
function publicLabel(data){
  const allowed={1:['settings','bluetooth','airplane mode'],2:['general','software update','airdrop'],4:['screen time'],7:['battery usage','battery'],9:['device management'],16:['history','multiplayer','battle royale'],18:['testflight','previous tests']};
  if(!allowed[index])return;
  for(const block of data.blocks||[])for(const para of block.paragraphs||[])for(const line of para.lines||[]){
    if(line.confidence>=85&&allowed[index].includes(line.text.trim().toLowerCase())){
      sampleRegions([line.bbox]);return;
    }
  }
}
const publicTasks={usage:['day','week'],activity:['battery usage','screen active','background activity'],store:['open'],history:['multiplayer','battle royale'],flightStore:['get','open']};
let candidate=null,cloudEnabled=false;
function isolate(data,key){
  candidate=null;
  if(!cloudEnabled||!publicTasks[key]||!$('cloud').checked)return;
  for(const block of data.blocks||[])for(const p of block.paragraphs||[])for(const line of p.lines||[]){
    if(line.confidence<85||!publicTasks[key].includes(line.text.trim().toLowerCase()))continue;
    const {x0,y0,x1,y1}=line.bbox,w=x1-x0,h=y1-y0;
    if(w<15||h<7||w>h*16||x0<0||y0<0||x1>canvas.width||y1>canvas.height)continue;
    const tmp=document.createElement('canvas');tmp.width=500;tmp.height=240;
    const c=tmp.getContext('2d'),scale=Math.min(440/w,95/h);
    c.fillStyle='white';c.fillRect(0,0,500,240);
    c.drawImage(canvas,x0,y0,w,h,250-w*scale/2,120-h*scale/2,w*scale,h*scale);
    const pixels=c.getImageData(0,0,500,240).data;
    const bytes=new Uint8Array(120000);
    for(let i=0;i<bytes.length;i++)bytes[i]=pixels[4*i+1];
    candidate={key,bytes};
    return;
  }
}
async function optionalReview(id,key){
  if(!candidate||candidate.key!==key||!$('cloud').checked||id!==epoch)return;
  const bytes=candidate.bytes;
  candidate=null;
  try{
    note('Checking the isolated label locally…');
    const r=await fetch('./api/guided/fragment',{method:'POST',body:bytes,headers:{'x-check':token,'x-version':String(version),'Content-Type':'application/octet-stream'},signal:AbortSignal.timeout(22000)});
    if(!r.ok||id!==epoch)return;
    const crop=await r.json();
    if(id!==epoch)return;
    const box=$('review-crop');
    box.querySelector('img').src='data:image/png;base64,'+crop.png;
    const consent=await new Promise(resolve=>{
      const finish=()=>{clearTimeout(timer);resolve(box.returnValue==='approve');};
      box.addEventListener('close',finish,{once:true});
      const timer=setTimeout(()=>box.close('decline'),15000);
      box.returnValue='decline';box.showModal();
    });
    box.querySelector('img').removeAttribute('src');
    if(id===epoch&&consent)await post('approve',{id:crop.id,consent:true});
  }catch{cloudEnabled=false;}finally{bytes.fill(0);}
}
function stop(){
  candidate=null;if($('review-crop').open)$('review-crop').close('decline');
  sample=null;
  $('skip').hidden=true;skip=false;epoch++;clearTimeout(timer);localDevice=null;
  video.srcObject?.getTracks().forEach(t=>t.stop());video.srcObject=null;video.hidden=true;
  canvas.width=canvas.height=0;
  worker?.terminate();worker=null;
  try{speechSynthesis.cancel();}catch{}
  $('pause').hidden=true;
}
function pause(message){
  stop();
  if(ended)return;
  note(message);$('go').hidden=false;$('go').disabled=posting;
  $('go').textContent=started?'Resume camera':'Agree and start';
}
function guide(){
  const [,n,prompt]=steps[index];
  $('stage').textContent='STEP '+n+' / 22';
  document.querySelector('progress').value=n;
  $('guide').textContent=prompt;speak(prompt);note('Looking for the requested page…');
}
function home(text,lines,w,h){
  if(/app library|software update|screen time|airplane mode|general|device management/.test(text))return false;
  const names=text.match(/\b(settings|photos|calendar|clock|camera|maps|weather|notes|mail|safari|messages|facetime|app store|testflight|files|music|reminders|youtube|whatsapp|instagram|tiktok|codm)\b/g)||[];
  const rows=new Map();
  for(const line of lines){
    for(const word of line.words||[]){
      const b=word.bbox;
      if(word.confidence<45||word.text.length<3||b.x1-b.x0>w*.29)continue;
      const y=Math.round(b.y0/(h*.04));
      if(!rows.has(y))rows.set(y,new Set());
      rows.get(y).add(Math.floor(b.x0/(w*.16)));
    }
  }
  const grid=[...rows.values()].filter(row=>row.size>=3).length;
  return grid>=2&&(new Set(names).size>=2||(/\bsearch\b/.test(text)&&grid>=3));
}
async function report(result,labels,id,fields={}){
  posting=true;
  $('skip').hidden=true;skip=false;
  try{
    const crop=result==='seen'&&sample?.index===index?sample.bytes:undefined;
    sample=null;
    const data=await post('guided',{key:steps[index][0],result,tags:labels,crop,fields});
    version=data.version;
    if(ended)return;
    if(data.done){
      ended=true;localDevice=null;stop();$('go').hidden=$('end').hidden=true;
      $('stage').textContent='FINISHED';
      $('guide').textContent='Check finished. You can continue gaming.';
      document.querySelector('progress').value=22;
      note('Camera off. Results sent. You can close this page.');speak($('guide').textContent);
      return;
    }
    index++;
    if(id===epoch){
      const auth=['hidden','lobby'].includes(steps[index][0]);
      if(auth){
        stop();
        $('go').hidden=false;
        $('go').textContent='Resume camera';
        $('skip').hidden=false;
      }
      guide();
      if(auth)note('Camera off. Authenticate privately if needed. Resume only when safe, or choose Unavailable.');
    }
  }finally{posting=false;$('go').disabled=false;}
}
// Fast path: find aligned, similarly sized icon tiles without reading labels.
function iconLayout(rgba,w,h){
  const n=w*h, seen=new Uint8Array(n), queue=new Int32Array(n),tiles=[];
  function similar(i,j){
    i*=4;j*=4;
    return Math.abs(rgba[i]-rgba[j])+Math.abs(rgba[i+1]-rgba[j+1])+Math.abs(rgba[i+2]-rgba[j+2])<64;
  }
  for(let seed=0;seed<n;seed++){
    if(seen[seed])continue;
    let left=w,top=h,right=0,bottom=0,count=1;
    queue[0]=seed;seen[seed]=1;
    for(let k=0;k<count;k++){
      const i=queue[k],x=i%w,y=(i/w)|0;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      for(let d=0;d<4;d++){
        const j=d===0?i-1:d===1?i+1:d===2?i-w:i+w;
        if(j<0||j>=n||seen[j]||(d===0&&!x)||(d===1&&x===w-1)||!similar(seed,j))continue;
        seen[j]=1;queue[count++]=j;
      }
    }
    const a=right-left+1,b=bottom-top+1;
    if(a>=8&&a<=w*.25&&a/b>.74&&a/b<1.32&&count>a*b*.39)
      tiles.push({x:(left+right)/2,y:(top+bottom)/2,size:(a+b)/2});
  }
  if(tiles.length>150)return false;
  for(const t of tiles){
    const s=t.size;
    const peers=tiles.filter(p=>Math.abs(p.size-s)<s*.25);
    const row=peers.filter(p=>Math.abs(p.y-t.y)<s*.33).sort((a,b)=>a.x-b.x);
    if(row.length<3)continue;
    for(let i=0;i+2<row.length;i++){
      const trio=row.slice(i,i+3),gap=trio[1].x-trio[0].x;
      if(gap<s*1.08||gap>s*2.55||Math.abs(trio[2].x-trio[1].x-gap)>gap*.22)continue;
      if(peers.some(p=>Math.abs(p.y-t.y)>s*1.15&&Math.abs(p.y-t.y)<s*5&&
        trio.every(a=>peers.some(b=>Math.abs(b.y-p.y)<s*.36&&Math.abs(b.x-a.x)<s*.4))))return true;
    }
    // A compact iPad dock is a single long row of regular icon tiles.
    if(t.y>h*.62&&row.length>=6&&row.at(-1).x-row[0].x>w*.36&&
      row.slice(1).every((p,i)=>p.x-row[i].x>s&&p.x-row[i].x<s*1.65))return true;
  }
  return false;
}
// Find the orange airplane, blue network pair and green cellular row.
// Other aligned color columns only localize OCR, never verify a page alone.
function settingsColumn(rgba,w,h){
  const colors=new Uint8Array(w*h),q=new Int32Array(w*h),icons=[];
  for(let i=0;i<colors.length;i++){
    const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2];
    colors[i]=r>g+24&&g>b+30?1:b>r+50&&b>g+23?2:g>r+28&&g>b+20?3:0;
  }
  for(let i=0;i<colors.length;i++){
    const c=colors[i];if(!c)continue;
    let x0=w,x1=0,y0=h,y1=0,n=1;
    q[0]=i;colors[i]=0;
    for(let k=0;k<n;k++){
      const j=q[k],x=j%w,y=(j/w)|0;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let d=0;d<4;d++){
        const p=j+[1,-1,w,-w][d];
        if(colors[p]===c&&Math.abs(p%w-x)<=1){colors[p]=0;q[n++]=p;}
      }
    }
    const a=x1-x0+1,b=y1-y0+1;
    if(a>=5&&a<w*.12&&a/b>.68&&a/b<1.5&&n>.33*a*b&&x0<w*.72)
      icons.push({x:(x0+x1)/2,y:(y0+y1)/2,c,s:(a+b)/2});
  }
  if(icons.length>140)return null;
  let best=null;
  for(const a of icons){
    const rows=icons.filter(b=>Math.abs(b.x-a.x)<a.s*.55&&Math.abs(b.s-a.s)<a.s*.38).sort((a,b)=>a.y-b.y);
    if(rows.length<3)continue;
    for(let j=0;j<=rows.length-3;j++){
      const [p,b,c,d]=rows.slice(j,j+4),gap=b.y-p.y;
      if(gap<a.s*1.13||gap>a.s*2.35||Math.abs(c.y-b.y-gap)>gap*.28)continue;
      const exact=p.c===1&&b.c===2&&c.c===2&&d?.c===3&&Math.abs(d.y-c.y-gap)<gap*.3;
      if(exact||!best)best={...p,exact,icons:exact?[p,b,c,d]:[]};
      if(exact)return best;
    }
  }
  return best;
}
function iosPage(index,text,column){
  const count=patterns=>patterns.filter(r=>r.test(text)).length;
  if(index===1){
    const network=count([/blue\s*tooth/,/wi[\s.‑–-]*fi/,/airplane mode/,/cellular|mobile (data|service)/,/personal hotspot/,/\bvpn\b/]);
    const account=/apple (account|id)|icloud/.test(text);
    const others=count([/general/,/notifications/,/battery/,/display.{0,5}brightness/,/sounds.{0,5}haptics/,/accessibility/,/control cent(er|re)/,/privacy.{0,5}security/,/screen time/,/wallpaper/]);
    const title=/\bsett[i1l]ngs\b/.test(text);
    return title&&(network>=1||others>=2||account&&others>=1) ||
      network>=3||network>=2&&(column||others>=1||account)||
      others>=3&&(network>=1||account||column)||others>=4;
  }
  if(index===2){
    const rows=count([/software update/,/airdrop/,/airplay/,/(iphone|ipad) storage/,/background app refresh/,/date .{0,4}time/,/language .{0,4}region/,/applecare/]);
    return /\babout\b/.test(text)&&(rows>=1||/general/.test(text))||rows>=3;
  }
  const version=/(?:ipad\s*os|ios|software)\s*version/.test(text);
  const fields=count([/model\s*name/,/model\s*(?:number|no\b)/,/serial\s*(?:number|no\b)/]);
  return fields>=2||fields>=1&&(version||/\babout\b/.test(text))||version&&/\bname\b/.test(text)&&/\babout\b/.test(text);
}
// Read only labeled rows. No storage, logging or network access for identifiers.
function readAbout(raw){
  const model=raw.match(/model\s+number[ \t:]+([A-Z0-9]{4,14}(?:\/[A-Z])?)\b/i)?.[1];
  const serial=raw.match(/serial\s+number[ \t:]+([A-Z0-9]{8,14})\b/i)?.[1];
  return {model,serial};
}
let localDevice=null,skip=false;
$('skip').onclick=async()=>{
 if(!posting&&started&&!video.srcObject&&!ended){
   try{await report('unclear',[],epoch);}catch{note('Could not submit. Retry.');}
   return;
 }
 if(!posting){skip=true;$('skip').hidden=true;note('Marking this page incomplete…');}};
window.addEventListener('pagehide',()=>{localDevice=null;});
// Test the four orientations on a small copy. Keep the camera preview unchanged.
function orient(video,w,h,turn,max){
  const scale=Math.min(1,max/Math.max(w,h));
  canvas.width=(turn%2?h:w)*scale;canvas.height=(turn%2?w:h)*scale;
  ctx.save();
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.rotate(turn*Math.PI/2);
  ctx.drawImage(video,-w*scale/2,-h*scale/2,w*scale,h*scale);
  ctx.restore();
}
// iPad General pane: large grey header icon, three smaller grey rows
// (About, Software Update, Storage), then a separated blue AirDrop row.
function generalPane(rgba,w,h){
  const mask=new Uint8Array(w*h),q=new Int32Array(w*h),boxes=[];
  for(let i=0;i<mask.length;i++){
    const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2];
    mask[i]=b>r+40&&b>g+12?2:Math.max(r,g,b)<164&&Math.max(r,g,b)-Math.min(r,g,b)<42?1:0;
  }
  for(let i=0;i<mask.length;i++){
    const color=mask[i];if(!color)continue;
    let l=w,t=h,r=0,b=0,n=1;
    q[0]=i;mask[i]=0;
    for(let k=0;k<n;k++){
      const j=q[k],x=j%w,y=(j/w)|0;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(const p of [j-1,j+1,j-w,j+w]){
        if(mask[p]===color&&Math.abs(p%w-x)<2){mask[p]=0;q[n++]=p;}
      }
    }
    const size=r-l+1,height=b-t+1;
    if(size>=6&&size<=w*.09&&size/height>.7&&size/height<1.45&&n>size*height*.35)
      boxes.push({x:l,y:t,s:size,color});
  }
  if(boxes.length>260)return false;
  for(const head of boxes){
    if(head.color!==1||head.x<w*.15||head.y>h*.42)continue;
    const unit=head.s/2;
    const rows=boxes.filter(p=>Math.abs(p.x-head.x)<unit*.55&&Math.abs(p.s-unit)<unit*.33);
    const near=(pos,delta,color)=>rows.some(p=>p.color===color&&Math.abs(p.y-pos)<unit*delta);
    for(const a of rows){
      if(a.color!==1||a.y<head.y+unit*5||a.y>head.y+unit*10)continue;
      if(near(a.y+unit*1.8,.45,1)&&near(a.y+unit*3.6,.65,1)&&near(a.y+unit*11.5,2,2))return true;
    }
  }
  return false;
}
function menuAngle(video,w,h,last){
  let candidate=null;
  for(const turn of new Set([last,3,1,0,2])){
    orient(video,w,h,turn,560);
    const column=settingsColumn(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
    if(!column)continue;
    if(column.exact)return {turn,column};
    if(!candidate||column.x/canvas.width<candidate.left)candidate={turn,column,left:column.x/canvas.width};
  }
  return candidate;
}
function sharpenText(){
  const w=canvas.width,h=canvas.height,img=ctx.getImageData(0,0,w,h),d=img.data;
  const integral=new Int32Array((w+1)*(h+1));
  for(let y=0;y<h;y++){
    let sum=0;
    for(let x=0;x<w;x++){
      const i=4*(y*w+x);
      sum+=d[i]=(d[i]+2*d[i+1]+d[i+2])>>2;
      integral[(y+1)*(w+1)+x+1]=sum+integral[y*(w+1)+x+1];
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const l=Math.max(0,x-12),r=Math.min(w,x+13),t=Math.max(0,y-12),b=Math.min(h,y+13);
    const mean=(integral[b*(w+1)+r]-integral[b*(w+1)+l]-integral[t*(w+1)+r]+integral[t*(w+1)+l])/((r-l)*(b-t));
    const i=4*(y*w+x);
    d[i]=d[i+1]=d[i+2]=mean>120?255+(d[i]-mean+5)*4:255-(d[i]-mean-5)*4;
  }
  ctx.putImageData(img,0,0);
}
async function scan(id){
 const expected=()=>steps[index][0];
 const model=await loadModel();
 let unstable=0,angle=0,misses=0,hits=0,lastReady=Date.now(),lastFrame=null,prior={},attempts=0;
 while(id===epoch&&!ended){
   if(Date.now()-lastReady>10000){await post('ready');lastReady=Date.now();}
   if(id!==epoch)return;
   const vw=video.videoWidth,vh=video.videoHeight;
   if(!vw||!vh||video.readyState<2)throw Error('Resume camera when ready.');
   const key=expected();
   const found=index>=1&&index<=11?menuAngle(video,vw,vh,angle):null;
   if(found)angle=found.turn;
   const turn=!found&&!hits&&misses>=2?(angle+[3,1,2,0][(misses-2)%4])%4:angle;
   const draw=n=>orient(video,vw,vh,turn,n);
   draw(96);
   const smallWidth=canvas.width,smallHeight=canvas.height;
   const frame=ctx.getImageData(0,0,canvas.width,canvas.height).data;
   let motion=0;
   if(lastFrame?.length===frame.length){
     for(let j=0;j<frame.length;j+=4)motion+=Math.abs(frame[j+1]-lastFrame[j+1]);
     motion/=frame.length/4;
   }else motion=255;
   lastFrame=frame;
   if(motion>22&&!skip){
     if(++unstable>=18){unstable=0;misses+=3;speak("Hold the camera steady.");if(misses>=9){await report("unclear",[],id);if(id!==epoch)return;misses=0;attempts=0;lastFrame=null;} }
     hits=0;note('Hold steady and scroll slowly.');
     await new Promise(r=>setTimeout(r,180));continue;
   }
   unstable=0;
   const visual={};
   if(key==='home'){
     draw(360);
     visual.grid=iconLayout(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
   }
   if(key==='settings'||key==='general'){
     visual.network=!!found?.column.exact;
     draw(700);
     visual.pane=generalPane(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
     if(visual.network&&found.column.icons){
       draw(560);
       sampleRegions(found.column.icons.map(({x,y,s})=>({x0:x-s*.44,y0:y-s*.44,x1:x+s*.44,y1:y+s*.44})));
     }
   }
   let input={visual},text='',fields={},reading=null;
   // Read labels opportunistically without waiting for OCR startup on Home.
   if(!skip&&(!visual.grid||worker)&&!(key==='settings'&&visual.network)&&!(key==='general'&&visual.pane)){
     if(!worker){await new Promise(r=>setTimeout(r,150));continue;}
     const screen=quad(frame,smallWidth,smallHeight);
     draw(1280);
     if(!found)rectify(ctx,screen);
     if(index>=1&&index<=11&&canvas.width>canvas.height&&found&&misses%3!==2){
       const w=canvas.width,h=canvas.height;
       const start=Math.min(.5,(found.column.x+8*found.column.s)/560);
       const x=index===1?0:start*w;
       const width=index===1?w*.52:w-x;
       const tmp=document.createElement('canvas');
       tmp.width=Math.min(1200,width*2);tmp.height=tmp.width*h/width;
       tmp.getContext('2d').drawImage(canvas,x,0,width,h,0,0,tmp.width,tmp.height);
       canvas.width=tmp.width;canvas.height=tmp.height;
       ctx.drawImage(tmp,0,0);tmp.width=tmp.height=0;
     }
     const layout=geometry(ctx);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     if(id!==epoch)return;
     const pixels=new Uint8Array(await blob.arrayBuffer());
     if(id!==epoch)return;
     const engine=worker;
     let limit;
     reading=await Promise.race([engine.recognize(pixels,{}, {text:true,blocks:true}),
       new Promise(resolve=>{limit=setTimeout(()=>resolve(null),9000);})]).finally(()=>clearTimeout(limit));
     if(id!==epoch)return;
     if(!reading){worker=null;engine.terminate();reloadReader(id);hits=0;if(++misses>=3){await report('unclear',[],id);if(id!==epoch)return;misses=0;attempts=0;lastFrame=null;}continue;}
     const {data}=reading;
     text=data.text.toLowerCase().replace(/\s+/g,' ');
     if(/enter (your )?(passcode|password)|face id required|verify your identity/.test(text))return pause('Unlock privately before resuming.');
     input=evidence(data,canvas.width,canvas.height);
     Object.assign(input.visual,layout);
     if(visual.grid)input.visual.grid=true;
     if(key==='home'&&!visual.grid)input.visual.names=home(text,(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines)),canvas.width,canvas.height);
     if(key==='usage'){
       fields.tab=tab(data,ctx);
       fields.date=/\byesterday\b/.test(text)?'yesterday':/\btoday\b/.test(text)?'today':'unknown';
       fields.device=/all devices/.test(text)?'combined':/this (iphone|ipad|device)/.test(text)?'current':'unknown';
     }
     const seconds=durationSeconds(key,data.text);
     if(seconds)fields.seconds=seconds;
     if(key==='about'){
       const {model,serial}=readAbout(data.text);
       const m=localStorage.getItem('hc_registered_model'),s=localStorage.getItem('hc_registered_serial');
       fields.comparison=model&&serial&&m&&s?
         (model.toUpperCase()===m.toUpperCase()&&serial.toUpperCase()===s.toUpperCase()?'match':'mismatch'):'unavailable';
     }
     if(key==='basic'){
       const uid=text.match(/\buid\s*[:#]?\s*(\d{15,22})\b/)?.[1];
       const ref=localStorage.getItem('hc_registered_uid');
       fields.comparison=uid&&/^\d{15,22}$/.test(ref||'')?(uid===ref?'match':'mismatch'):'unavailable';
     }
     if($('share').checked)publicLabel(data);
     isolate(data,key);
   }
   ctx.clearRect(0,0,canvas.width,canvas.height);
   const rows=features(input);
   const values=vector(rows,input.text);
   const tensor=new ort.Tensor('float32',Float32Array.from(values),[1,values.length]);
   const {scores}=await model.run({features:tensor});
   if(id!==epoch)return;
   const verdict=choose(rows,scores.data,key);
   const selected=key!=='usage'||fields.tab==='day'&&fields.date==='today'&&fields.device==='current';
   const ok=verdict==='seen'&&selected;
   hits=ok?hits+1:0;
   if(ok){angle=turn;misses=0;}
   else misses++;
   if(skip||hits>=2||misses>=9){
     const labels=indicators(key,text).filter(k=>prior.labels?.includes(k));
     if(fields.seconds!==prior.seconds)delete fields.seconds;
     if(fields.comparison!==prior.comparison)fields.comparison='unavailable';
     if(misses>=9&&!skip&&verdict==='unknown')await optionalReview(id,key);
     if(id!==epoch)return;
     candidate=null;
     await report(hits>=2&&!skip?'seen':'unclear',labels,id,fields);
     if(id!==epoch)return;
     hits=misses=attempts=0;prior={};lastFrame=null;
   }else if(ok)note('Hold steady…');
   else if(misses>=3*(attempts+1)&&attempts<2){
     attempts++;
     $('skip').hidden=false;
     const tip=verdict==='wrong'?steps[index][2]:!selected?'Select Day, today and this device.':attempts===1?'Move closer and reduce glare.':'Adjust the angle and scroll slowly.';
     note(tip);speak(tip);
   }
   prior=hits?{...fields,labels:indicators(key,text)}:{};
   await new Promise(r=>setTimeout(r,180));
 }
}
function reloadReader(id){
    const loadReader=async()=>{
    const base=new URL('./ocr/',location.href).href;
    const reader=await Tesseract.createWorker('eng',1,{workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,cacheMethod:'none'});
    if(id!==epoch)return reader.terminate();

    await reader.setParameters({tessedit_pageseg_mode:'11'});
    if(id!==epoch)return reader.terminate();
    worker=reader;
    };
    loadReader().catch(()=>{if(id===epoch)pause('Screen reader unavailable. Please resume.');});
}
async function start(){
  const id=++epoch;
  $('go').hidden=true;$('pause').hidden=false;
  speak('Starting check.');
  note('Opening camera…');
  timer=setTimeout(()=>pause('Camera or screen reader took too long. Open in Safari or Chrome.'),45000);
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    if(id!==epoch)return stream.getTracks().forEach(t=>t.stop());
    video.srcObject=stream;video.hidden=false;$('intro').hidden=true;
    await video.play();
    if(id!==epoch)return;
    reloadReader(id);
    await loadModel();
    if(id!==epoch)return;
    if(!started){
      const reply=await post('consent',{share:$('share').checked});
      cloudEnabled=reply.cloud===true;token=reply.token;version=reply.version;started=true;
      history.replaceState(null,'',location.pathname);
    }
    if(id!==epoch)return;
    clearTimeout(timer);guide();await scan(id);
  }catch(e){if(!ended&&(id===epoch||posting||$('pause').hidden))pause(e.message||'Unable to start camera.');}
}
$('go').onclick=start;
$('pause').onclick=()=>pause('Camera off. Resume when safe.');
document.onvisibilitychange=()=>{if(document.hidden&&!$('pause').hidden)$('pause').click();};
window.onpagehide=()=>{if(!ended)pause('Camera off.');};
$('end').onclick=async()=>{
  ended=true;localDevice=null;stop();$('go').hidden=true;
  try{await post('withdraw');note('Check withdrawn.');$('end').hidden=true;}
  catch{note('Camera off. Withdrawal not confirmed. Try again.');}
};
if(!/^[A-Za-z0-9_-]{43}$/.test(token))note('Open the complete invitation from Discord.');
else post('ready').then(()=>{
  note('Ready · 22 screens · English iOS');$('go').hidden=$('end').hidden=false;
}).catch(e=>note(e.message));
})();

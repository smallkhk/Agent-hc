const $=id=>document.getElementById(id);
const video=document.querySelector('video'), canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
let token=location.hash.slice(1),version=0,state,epoch=0,ended=false;
history.replaceState(null,'',location.pathname);
function stop(clear=true){
  epoch++;
  video.srcObject?.getTracks().forEach(t=>t.stop());
  video.srcObject=null;
  video.hidden=true;
  if(clear){canvas.hidden=true;ctx.clearRect(0,0,500,240);$('pause').hidden=true;}
}
async function post(action,bytes,extra={}){
  const response=await fetch('/api/checks/'+action,{method:'POST',headers:{
    'x-check':token,'x-version':String(version),'Content-Type':bytes?'application/octet-stream':'application/json'
  },body:bytes||JSON.stringify({...extra,reason:$('reason')?.value||'none'})});
  if(!response.ok) throw Error(({410:'Link expired or already used.',423:'End parallel Hand Cam first.',429:'Worker busy. Try again.'})[response.status]||'Unable to check. Retry or skip.');
  return response.json();
}
function button(text,fn){
  const b=document.createElement('button');
  b.textContent=text;
  b.onclick=async()=>{
    $('actions').replaceChildren();
    try{await fn();}catch(e){stop();render();$('note').textContent=e.message;}
  };
  $('actions').append(b);
}
async function advance(action,bytes){
  stop();
  $('note').textContent='Checking…';
  try{
    const result=await post(action,bytes);
    if(ended)return;
    state=result;
    ({token,version}=state);
    render();
  }finally{bytes?.fill(0);}
}
function speak(){
  if(window.speechSynthesis){
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance($('guide').textContent));
  }
}
async function preview(cloud=false){
  const ticket=++epoch;
  $('pause').hidden=false;
  await post('ready');
  if(ticket!==epoch)return;
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
  if(ticket!==epoch)return stream.getTracks().forEach(t=>t.stop());
  video.srcObject=stream;
  video.hidden=false;
  await video.play();
  if(ticket!==epoch)return;
  button('Freeze strip for inspection',()=>{
    const w=video.videoWidth,h=video.videoHeight,scale=Math.min(w/500,h/240);
    ctx.drawImage(video,(w-500*scale)/2,(h-240*scale)/2,500*scale,240*scale,0,0,500,240);
    stop(false);
    canvas.hidden=false;
    $('note').textContent='Inspect this strip. Discard if anything private is visible.';
    button(cloud?'Prepare cropped label locally':'Approve this strip for local OCR',()=>{
      const pixels=ctx.getImageData(0,0,500,240).data;
      const gray=new Uint8Array(120000);
      for(let i=0;i<gray.length;i++)gray[i]=(pixels[i*4]+pixels[i*4+1]*2+pixels[i*4+2])/4;
      pixels.fill(0);
      if(cloud)return prepare(gray);
      return advance('frame',gray);
    });
    button('Discard',()=>{stop();render();});
  });
}
function render(){
  $('actions').replaceChildren();
  if(ended)return;
  $('note').textContent='';
  if(!state)return button('I agree · Start',()=>advance('consent'));
  const {run,index,prompt}=state;
  if(index===13){
    $('title').textContent='Submitted for human review';
    $('guide').textContent='Camera stopped. You may close this page.';
    $('end').hidden=true;
    return;
  }
  $('title').textContent='Step '+(index+1)+' of 13';
  $('guide').textContent=(run.status==='retry'?'Unclear. Check the page and hold still. ':'')+prompt;
  speak();
  button('Repeat instructions',render);
  if(index===12){
    for(const step of run.steps){
      const p=document.createElement('p');
      p.textContent=[step.ended,step.key,step.status,JSON.stringify(step.observation)].join(' · ');
      $('actions').append(p);
    }
    const select=document.createElement('select');
    select.id='reason';
    for(const reason of ['none','privacy','unavailable','different version','timing unclear','discuss privately'])
      select.add(new Option('Explanation · '+reason,reason));
    $('actions').append(select);
    return button('Submit to admin',()=>advance('submit'));
  }
  if([1,7].includes(index)){
    $('note').textContent='Camera off. Compare against your registration yourself. Select unavailable without a trusted reference.';
    for(const answer of ['match','mismatch','unavailable'])button(answer,()=>advance(answer));
  }else button('Authentication finished · Other cameras off · Preview',()=>preview());
  if(state.labels)button('Optional Groq review · Frame just one label ('+state.labels.join(', ')+')',()=>preview(true));
  button('Skip as incomplete',()=>advance('skip'));
}
$('pause').onclick=()=>{stop();render();};
document.onvisibilitychange=()=>{if(document.hidden&&!$('pause').hidden)$('pause').click();};
window.onpagehide=()=>stop();
$('end').onclick=async()=>{
  ended=true;stop();window.speechSynthesis?.cancel();render();
  $('guide').textContent='Capture stopped.';
  try{await post('withdraw');$('note').textContent='Check withdrawn.';}
  catch{$('note').textContent='Withdrawal unconfirmed. Try again.';}
};
render();

async function prepare(gray){
  stop();
  const ticket=epoch;
  $('pause').hidden=false;
  try{
    const crop=await post('fragment',gray);
    if(ticket!==epoch||ended)return;
    const image=new Image();
    image.src='data:image/png;base64,'+crop.png;
    image.alt='Exact label for Groq';
    $('actions').append(image);
    $('note').textContent='Send only this image to Groq for a second opinion? Decline if it contains anything private. Expires in 30 seconds.';
    const timer=setTimeout(()=>{if(ticket===epoch){stop();render();}},30000);
    button('I confirm this label is anonymous · Send to Groq',async()=>{
      clearTimeout(timer);
      stop();
      const {label}=await post('approve',null,{id:crop.id,consent:true});
      if(ended)return;
      state.run.steps.at(-1).observation.cloudLabel=label;
      state.labels=null;
      render();
      $('note').textContent='Groq result · '+label+'. Please retry locally or skip for admin review.';
    });
    button('Decline',async()=>{clearTimeout(timer);stop();render();await post('discard');});
  }catch{
    if(ticket===epoch){stop();render();$('note').textContent='Could not isolate a safe label. Continue locally.';}
  }finally{gray.fill(0);}
}

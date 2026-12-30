import anchors from './anchors.js';
export function vector(rows,text=''){
 const clean=' '+text.toLowerCase().replace(/[^a-z]+/g,' ').trim()+' ';
 return rows.flatMap(r=>r.vector).concat(anchors.map(word=>Number(clean.includes(' '+word+' '))));
}
// Each row: stable key, spoken prompt, title variants, independent evidence groups.
// # features are computed from pixels. Titles must be standalone, near the top.
export const pages=[
 ['home','Show your Home Screen.','','#grid|#dock|#names|search'],
 ['settings','Open Settings.','settings','#network|wi fi|bluetooth|airplane mode|cellular/mobile data|personal hotspot|icloud/apple account|notifications|battery|screen time|general'],
 ['general','Tap General.','general','#pane|about|software update|airdrop/air drop|background app refresh|ipad storage/iphone storage|airplay'],
 ['about','Tap About. Show the labels at the top.','about','model name|model number|serial number|ios version/ipados version/ipad os version|capacity|available'],
 ['screen','Open Screen Time.','screen time','see all app/see all activity|downtime|app limits|always allowed|#chart'],
 ['usage','Show all activity. Select Day, today and this device.','app website activity/screen time','day|week|most used|show more|#duration|#chart|today/yesterday'],
 ['detail','Tap Call of Duty in Most Used.','call of duty/codm','call of duty/codm|#duration|#chart|activision|games|app limit|category|developer'],
 ['battery','Open Battery settings.','battery','battery health|low power mode|charging|battery percentage|battery level|#chart'],
 ['activity','Show all battery usage and app activity.','battery usage/activity','screen active/screen on|screen idle/screen off|foreground/background activity|recently deleted|#duration|#chart|by app/app activity'],
 ['profiles','Open VPN and Device Management.','vpn device management/vpn and device management','vpn|configuration profile|device management|signed by|not connected|work or school|#empty'],
 ['apps','Open Settings, Apps. Stay out of Hidden Apps until the camera stops.','apps','search|default apps|hidden apps|#list'],
 ['hidden','Only after unlocking privately, show Hidden Apps or its empty state.','hidden apps','no hidden apps/no apps|#list|#empty'],
 ['search','Search the App Store for Call of Duty.','search/app store','search|#list|get/open|games/apps|call of duty|#buttons'],
 ['store','Tap the COD Mobile listing. Show the publisher.','call of duty','call of duty|activision|ratings|screenshots/preview|get/open|age|#chart'],
 ['lobby','Open COD Mobile. Pause before signing in. Show the lobby.','','multiplayer|battle royale|loadout|ranked match|clan|events|store|#cards'],
 ['basic','Open Player Profile, Basic.','basic/player profile','basic|player profile|uid|level|matches|achievements'],
 ['history','Open History and show recent match results.','history/match history','history|battle royale/multiplayer|time survived/duration|victory/defeat|#date|#duration'],
 ['flightStore','Show the TestFlight App Store listing. Do not install anything.','testflight','testflight|get/open|ratings|apple|preview/screenshots'],
 ['flight','If already installed, show TestFlight. Otherwise choose Unavailable.','testflight','previous tests/previously tested|beta apps/currently testing|testing|build|redeem|expires|no apps'],
 ['shortcuts','Show Shortcuts. Do not run them.','shortcuts/all shortcuts','all shortcuts|automation|gallery|folders|#cards'],
 ['files','Open Files and tap Browse.','browse/files','browse|recents|locations|on my ipad/on my iphone|icloud drive|search'],
 ['fileSearch','Search Files for COD. Only show game related results.','search','cod/codm/call of duty|search|no results/results|#list|on my ipad/on my iphone|#query']
];
const norm=t=>t.replace(/ipad\s*os|ios\b/gi,s=>s.toLowerCase()).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/test flight/g,'testflight').replace(/[^a-z0-9]+/g,' ').trim();
function near(a,b){
 if(a===b)return true;
 if(b.length<5||Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,errors=0;
 while(i<a.length&&j<b.length){
   if(a[i]===b[j]){i++;j++;continue;}
   if(++errors>1)return false;
   if(a.length>=b.length)i++;
   if(b.length>=a.length)j++;
 }
 return errors+a.length-i+b.length-j<=1;
}
function has(words,term){
 const parts=term.split(' ');
 if(parts.length>1&&words.includes(parts.join('')))return true;
 return words.some((_,i)=>parts.every((p,j)=>near(words[i+j]||'',p)));
}
export function features({text='',titles=[],visual={}}){
 const clean=norm(text),words=clean.split(' ');
 const rows=pages.map(([key,,title,groups])=>{
   const header=!!title&&titles.some(t=>title.split('/').some(a=>near(norm(t),a)));
   const flags=groups.split('|').map(g=>g.split('/').some(a=>a.startsWith('#')?visual[a.slice(1)]===true:has(words,a)));
   const [a,b,c,d,e,f,g]=flags;
   if(key==='hidden'&&clean==='no hidden apps')flags[2]=true;
   if(key==='lobby'&&has(words,'ranked'))flags[3]=true;
   if(key==='history'&&has(words,'player history'))flags[0]=true;
   if(key==='history'&&has(words,'result')&&has(words,'kills'))flags[3]=true;
   let ok=flags.filter(Boolean).length>=(header?2:3);
   switch(key){
    case 'home':ok=a||b||c&&d;break;
    case 'settings':ok=a||(b&&c)||ok&&(b||c||d||e||f||g||header)&&!visual.pane;break;
    case 'general':ok=a||(c&&(d||e||f))||(b&&(c||d||e||f))||(header&&(c||d||e||f));break;
    case 'about':ok=[a,b,c,d].filter(Boolean).length>=2||header&&(a||b||c||d)&&(e||f);break;
    case 'screen':ok=ok&&(a||b||c||d);break;
    case 'usage':ok=(a&&b&&has(words,'screen time')&&(g||e||f||has(words,'daily average')))||(a||b)&&(c||d||f)&&(g||e||f);break;
    case 'detail':ok=a&&b&&(has(words,'screen time')||has(words,'daily average')||g)&&!has(words,'most used')&&!has(words,'open');break;
    case 'battery':ok=ok&&(a||b||c||d||e)&&!has(words,'screen off');break;
    case 'activity':ok=(a||b||c||d||g)&&(e||f||g)&&flags.filter(Boolean).length>=2;break;
    case 'profiles':ok=header&&(b||d||e||f||g)||b&&c&&d;break;
    case 'apps':ok=header&&(d||b||c)&&!titles.some(t=>norm(t)==='hidden apps');break;
    case 'hidden':ok=header&&(a||b||c)||titles.some(t=>norm(t)==='no hidden apps')||clean==='no hidden apps';break;
    case 'search':ok=(a||header)&&(b||f)&&c&&!has(words,'ratings');break;
    case 'store':ok=a&&(b||c&&d)&&e&&!visual.buttons;break;
    case 'lobby':ok=(a||b)&&(c||d||e||f||a&&b&&has(words,'ranked'))&&!has(words,'history')&&!has(words,'player history');break;
    case 'basic':ok=(a||b)&&(c||d&&e||a&&b&&f)&&!has(words,'player history');break;
    case 'history':ok=(a||has(words,'player history'))&&b&&(c||d||e||f||has(words,'result')&&has(words,'kills'));break;
    case 'flightStore':ok=a&&b&&(c||d||e||header)&&!has(words,'beta testing made simple');break;
    case 'flight':ok=((header||has(words,'testflight'))&&(a||b||c||d||e||f||g)||has(words,'currently testing')&&has(words,'previously tested'))&&!has(words,'ratings')&&!has(words,'open');break;
    case 'shortcuts':ok=ok&&(a||header);break;
    case 'files':ok=ok&&(c||d||e)&&!visual.query&&!has(words,'call of duty');break;
    case 'fileSearch':ok=a&&f&&(c||d||e);break;
   }
   return {key,ok:Boolean(ok),vector:[+header,...flags.map(Number),...Array(12-flags.length).fill(0)]};
 });
 // The iPad sidebar persists when a more specific pane is open.
 const at=key=>rows.find(row=>row.key===key);
 if(at('about').ok)at('general').ok=false;
 if(at('usage').ok||at('detail').ok)at('screen').ok=false;
 if(at('activity').ok)at('battery').ok=false;
 if(at('history').ok)at('basic').ok=false;
 if(at('fileSearch').ok)at('files').ok=false;
 if(rows.slice(2,12).some(r=>r.ok))rows[1].ok=false;
 return rows;
}
export function choose(rows,scores,expected){
 const ranked=rows.map((r,i)=>({...r,score:scores[i]})).filter(r=>r.ok&&r.score>=1.95).sort((a,b)=>b.score-a.score);
 if(!ranked.length||ranked[1]&&ranked[0].score-ranked[1].score<.5)return 'unknown';
 return ranked[0].key===expected?'seen':'wrong';
}
export function weights(){
 return pages.flatMap(([key],i)=>Array.from({length:13},(_,j)=>pages.map((_,k)=>i!==k?0:j===0?1.6:(key==='home'&&j<=3||j===1&&['settings','general'].includes(key))?4:1)));
}
export function evidence(data,w,h){
 const lines=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines));
 const titles=lines.filter(l=>l.bbox.y0<h*.32&&l.confidence>=50&&l.bbox.x0<w*.75).map(l=>l.text.trim());
 const text=data.text||'';
 const visual={duration:/\b\d+\s*(?:h|min|m)\b|\d+:\d\d/i.test(text),date:/today|yesterday|\d+[./-]\d+/i.test(text),
 query:lines.some(l=>l.bbox.y0<h*.27&&/\b(codm?|call\s*of\s*duty)\b/i.test(l.text))};
 return {text,titles,visual};
}
export function tab(data,ctx){
 const words=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words||[])));
 const candidates=['day','week'].map(t=>words.find(w=>norm(w.text)===t&&w.confidence>55)?.bbox);
 if(!candidates.every(Boolean))return 'unknown';
 const [a,b]=candidates,h=a.y1-a.y0;
 if(Math.abs(a.y0-b.y0)>h*.6||h<5)return 'unknown';
 function mean(x,y){
   const p=ctx.getImageData(x,y,3,3).data;
   let total=0;
   for(let i=0;i<p.length;i+=4)total+=(p[i]+p[i+1]+p[i+2])/27;
   return total;
 }
 const score=({x0,x1,y0,y1})=>{
   const x=(x0+x1)/2;
   return [mean(x0-h*.45,(y0+y1)/2),mean(x1+h*.45,(y0+y1)/2),mean(x,y0-h*.3)].sort((x,y)=>x-y)[1];
 };
 const delta=score(a)-score(b);
 return Math.abs(delta)<15?'unknown':delta>0?'day':'week';
}
export function geometry(ctx){
 const {width:w,height:h}=ctx.canvas;
 const bytes=ctx.getImageData(0,0,w,h).data;
 const cols=[],rows=[],stride=Math.ceil(w/140);
 for(let y=0;y<h;y+=stride){
   let transitions=0,last=false;
   for(let x=0;x<w;x+=stride){
     const i=4*(y*w+x),c=x/stride;
     const saturated=Math.max(bytes[i],bytes[i+1],bytes[i+2])-Math.min(bytes[i],bytes[i+1],bytes[i+2])>58;
     if(saturated){cols[c]=(cols[c]||0)+1;if(!last)transitions++;}
     last=saturated;
   }
   rows.push(transitions);
 }
 return {chart:rows.filter(n=>n>=6).length>=4,list:cols.slice(0,45).some(n=>n>rows.length*.13),
 cards:rows.filter(n=>n>=2).length>rows.length*.22,buttons:cols.slice(97).some(n=>n>rows.length*.08)};
}

// Only these normalized observations may leave a recognized page.
export const scope={
 home:'game testflight esign mango duplicate',settings:'',general:'',about:'',
 screen:'',usage:'game today yesterday',detail:'game activision games adult',
 battery:'',activity:'game foreground background deleted today yesterday',
 profiles:'profile signed beta vpn empty',apps:'game testflight esign mango',hidden:'game testflight esign mango empty',
 search:'game',store:'game activision get open',lobby:'mp br',basic:'',
 history:'br mp survival today yesterday',flightStore:'get open',flight:'previous current game empty',
 shortcuts:'game config',files:'',fileSearch:'config package empty'
};
export function indicators(key,raw){
 const text=raw.toLowerCase();
 const game=/call of duty|\bcodm?\b/;
 const rules={game,testflight:/test\s*flight/,esign:/\be\s*sign\b/,mango:/\bmango\b/,
 duplicate:(text.match(/call of duty|\bcodm\b/g)||[]).length>1,
 signed:/signed by/,profile:/configuration profile|installed profile/,beta:/apple.*beta/,
 vpn:/vpn\s+connected/,empty:/no (hidden apps|apps|results|profiles|configuration profiles)/,
 foreground:/foreground|screen active|screen on/,background:/background activity/,deleted:/recently deleted/,
 today:/\btoday\b/,yesterday:/\byesterday\b/,activision:/activision/,games:/\bgames\b/,adult:/18\s*\+/,
 open:/\bopen\b/,get:/\bget\b/,previous:/previous tests|previously tested/,current:/currently testing|current tests/,
 br:/battle royale/,mp:/multiplayer/,survival:/time survived|survival time/,
 config:(key==='fileSearch'||game.test(text))&&/\b(config|esp)\b/.test(text),package:/\.(ipa|dylib|deb)\b/};
 return scope[key].split(' ').filter(k=>k&&(rules[k]===true||rules[k]?.test?.(text)));
}
export function durationSeconds(key,raw){
 if(!['usage','detail','activity','history'].includes(key))return;
 for(const line of raw.toLowerCase().split('\n')){
   if(!(key==='history'?/time survived|duration|survival time/:/call of duty|\bcodm?\b/).test(line))continue;
   const matches=[...line.matchAll(/\b(\d{1,3})\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g)];
   if(!matches.length||matches.length>3)continue;
   const seconds=matches.reduce((s,[,n,u])=>s+Number(n)*({h:3600,m:60,s:1}[u[0]]),0);
   if(seconds>0&&seconds<=86400)return seconds;
 }
}

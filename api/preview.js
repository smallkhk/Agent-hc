import express from 'express';
import cookieParser from 'cookie-parser';
import {requireAdmin} from './lib/adminAuth.js';
import {mountChecks} from './routes/checks.js';
import {active,invite} from './lib/checkInvite.js';
import {checkQuota} from './lib/bus.js';
if(process.env.CHECKS_PREVIEW!=='1')throw Error('Preview disabled');
const app=express(),admin=express.Router();
app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"});
  next();
});
// Cache only versioned runtime assets. Invitations and session data remain no-store.
const runtime={index:false,setHeaders:res=>res.setHeader('Cache-Control','private, max-age=3600')};
app.use('/ort',express.static('ort',runtime));
app.use('/ocr',express.static('ocr',runtime));
app.use(cookieParser(),express.json({limit:'16kb'}));
admin.use(requireAdmin);
app.use('/admin',admin);
app.use('/api/checks',(_,res)=>res.sendStatus(404));
mountChecks(app,admin,{active,invite,redis:checkQuota});
for(const file of ['admin.html','admin.css','admin.js','check.html','check.js','screen.js','anchors.js','landmarks.js','landmarks.onnx','theme.css','brand.js']){
  app.get('/'+file,(_,res)=>res.sendFile(file,{root:'web'}));
}
app.get('/',(_,res)=>res.sendFile('admin.html',{root:'web'}));
app.use((err,req,res,next)=>res.status(400).json({error:'Request failed.'}));
app.listen(Number(process.env.PREVIEW_PORT||3137),'127.0.0.1');

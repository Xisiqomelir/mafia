import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomInt,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const BASE='/mafia/', COOKIE='mafia_sid', TTL=86400000;
const port=Number(process.env.PORT||3211);
const origin=process.env.PUBLIC_ORIGIN||`http://127.0.0.1:${port}`;
const engineDir=resolve(process.env.ENGINE_DIR||fileURLToPath(new URL('../engine/',import.meta.url)));
const {Engine,DEFAULTS}=await import(pathToFileURL(engineDir+'/ending.mjs'));
const build='0.9.0';
const digest=b=>createHash('sha256').update(b).digest('hex').slice(0,16);
const js=readFileSync(new URL('./ui/ui.js',import.meta.url)),css=readFileSync(new URL('./ui/ui.css',import.meta.url));
const jsName=`ui.${digest(js)}.js`,cssName=`ui.${digest(css)}.css`;
const html=readFileSync(new URL('./ui/index.html',import.meta.url),'utf8').replace('__JS__',jsName).replace('__CSS__',cssName).replaceAll('__BUILD__',build);
const assets=new Map([['',{body:html,type:'text/html',immutable:false}],[jsName,{body:js,type:'text/javascript',immutable:true}],[cssName,{body:css,type:'text/css',immutable:true}],['ui.js',{body:js,type:'text/javascript',immutable:false}],['ui.css',{body:css,type:'text/css',immutable:false}]]);
const db=new DatabaseSync(process.env.DB_PATH||resolve('lobbies.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, expires INTEGER NOT NULL, state TEXT NOT NULL, rev INTEGER NOT NULL, phase_version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE);`);
const q=(sql,...a)=>db.prepare(sql).get(...a), all=(sql,...a)=>db.prepare(sql).all(...a), run=(sql,...a)=>db.prepare(sql).run(...a);
const token=()=>randomBytes(32).toString('hex'), hash=t=>createHash('sha256').update(t).digest('hex');
const cookie=(t,age)=>`${COOKIE}=${t}; Path=${BASE}; Max-Age=${age}; HttpOnly; SameSite=Lax${origin.startsWith('https:')?'; Secure':''}`;
function session(req){const t=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);return /^[a-f0-9]{64}$/.test(t||'')?q('SELECT s.*,r.expires FROM sessions s JOIN rooms r ON s.code=r.code WHERE token=? AND expires>?',hash(t),Date.now()):null;}
function room(code){return q('SELECT * FROM rooms WHERE code=? AND expires>?',code,Date.now());}
function engine(row){const state=JSON.parse(row.state);return new Engine(state.host,{state});}
function tx(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
function save(row,e){const old=JSON.parse(row.state),s=e.snapshot();const changed=old.phase!==s.phase||old.deadline!==s.deadline||old.day!==s.day;run('UPDATE rooms SET state=?,rev=rev+1,phase_version=phase_version+? WHERE code=?',JSON.stringify(s),Number(changed),row.code);}
function view(p){const r=room(p.code);if(!r)throw Error('Session expired');return {code:r.code,revision:r.rev,phaseVersion:r.phase_version,serverTime:Date.now(),game:engine(r).view(p.id)};}
const sockets=new Set();
function broadcast(code){for(const s of sockets){if(s.code!==code||s.readyState!==1)continue;try{const p=q('SELECT s.*,r.expires FROM sessions s JOIN rooms r ON s.code=r.code WHERE s.id=? AND r.expires>?',s.pid,Date.now());if(!p){s.close(4001,'Session expired');continue;}if(s.bufferedAmount>1024*1024){s.terminate();continue;}s.send(JSON.stringify({type:'state',state:view(p)}));}catch{s.terminate();}}}
function advance(code){const r=room(code);if(!r)return;const e=engine(r);if(e.tick()){tx(()=>save(r,e));broadcast(code);}}
function cleanup(){run('DELETE FROM rooms WHERE expires<=?',Date.now());for(const s of sockets)if(!room(s.code))s.close(4001,'Session expired');}
const commands={configure:(e,id,d)=>e.configure(id,d.useDefaults===true?DEFAULTS:d.timers,d.seats),setSeats:(e,id,d)=>e.setSeats(id,d.seats),cancelNomination:(e,id)=>e.cancelNomination(id),nominate:(e,id,d)=>e.nominate(id,d.target),removeRecruit:(e,id,d)=>e.removeRecruit(id,d.target),rematch:(e,id,d)=>e.rematch(id,all('SELECT id FROM sessions WHERE code=?',d.serverCode).map(x=>x.id)),start:(e,id)=>e.start(id),vote:(e,id,d)=>e.vote(id,d.target),action:(e,id,d)=>e.action(id,d.kind,d.target),faction:(e,id,d)=>e.faction(id,d.actor,d.target),predict:(e,id,d)=>e.predict(id,d.target),predictMob:(e,id,d)=>e.predictMob(id,d.target),message:(e,id,d)=>e.message(id,d.text),shoot:(e,id,d)=>e.shoot(id,d.target),retaliate:(e,id,d)=>e.retaliate(id,d.target),agreeDraw:(e,id,d)=>e.agreeDraw(id,d.agree)};
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){let b='';for await(const c of req){b+=c;if(Buffer.byteLength(b)>8192)throw Error('Too large');}const d=JSON.parse(b);if(!d||typeof d!=='object'||Array.isArray(d))throw Error('Invalid');return d;}
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,origin),path=url.pathname;if(!path.startsWith(BASE))return json(res,404,{error:'Not found'});const route=path.slice(BASE.length);let p=session(req);
if(req.method==='GET'&&route==='api/state'){if(p)advance(p.code);return json(res,200,{state:p?view(p):null});}
if(req.method==='GET'&&route.startsWith('api/revealed-card/')){if(!p)return json(res,401,{error:'Session expired'});const e=engine(room(p.code));const game=url.searchParams.get('game');if(game!==null&&game!==e.view(p.id).gameId)return json(res,409,{error:'Game changed'});let asset;try{asset=e.revealedCard(p.id,route.slice('api/revealed-card/'.length));}catch{return json(res,404,{error:'Card unavailable'});}const image=readFileSync(resolve(engineDir,'private/cards',asset));res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(image);}
if(req.method==='GET'&&route==='api/my-card'){if(!p)return json(res,401,{error:'Session expired'});const e=engine(room(p.code));const game=url.searchParams.get('game');if(game!==null&&game!==e.view(p.id).gameId)return json(res,409,{error:'Game changed'});let asset;try{asset=e.cardAsset(p.id);}catch{return json(res,409,{error:'Card unavailable'});}const image=readFileSync(resolve(engineDir,'private/cards',asset));res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(image);}
if(['GET','HEAD'].includes(req.method)&&assets.has(route)){const a=assets.get(route);res.writeHead(200,{'Content-Type':a.type+'; charset=utf-8','Cache-Control':a.immutable?'public, max-age=31536000, immutable':'no-cache, no-store, must-revalidate','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self' wss: ws:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});return res.end(req.method==='HEAD'?undefined:a.body);}
if(req.method!=='POST'||req.headers.origin!==origin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,403,{error:'Forbidden'});
const d=await body(req);p=session(req);
if(route==='api/create'||route==='api/join'){if(p)return json(res,409,{error:'Existing session'});if(typeof d.name!=='string'||d.name.length>80)throw Error('Invalid identity');cleanup();const id=token(),t=token();let code=String(d.code||'').toUpperCase();tx(()=>{if(route==='api/create'){if(q('SELECT count(*) n FROM rooms').n>=20)throw Error('Lobby limit');do{code=Array.from({length:6},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');}while(room(code));const e=new Engine(id);e.join(id,d.name);run('INSERT INTO rooms VALUES(?,?,?,?,?)',code,Date.now()+TTL,JSON.stringify(e.snapshot()),0,0);}else{const r=room(code);if(!r)throw Error('Lobby unavailable');const e=engine(r);e.join(id,d.name);save(r,e);}run('INSERT INTO sessions VALUES(?,?,?)',id,hash(t),code);});p=session({headers:{cookie:`${COOKIE}=${t}`}});res.setHeader('Set-Cookie',cookie(t,Math.floor((p.expires-Date.now())/1000)));broadcast(code);return json(res,200,{state:view(p)});}
if(!p)return json(res,401,{error:'Session expired'});
if(route==='api/leave'){const r=room(p.code),e=engine(r);if(e.s.phase!=='game_over'||e.s.host===p.id)return json(res,403,{error:'Only non-hosts may leave a completed game'});run('DELETE FROM sessions WHERE id=?',p.id);res.setHeader('Set-Cookie',cookie('',0));broadcast(p.code);return json(res,200,{state:null});}
if(route==='api/destroy'){const r=room(p.code);if(engine(r).snapshot().host!==p.id)return json(res,403,{error:'Forbidden'});run('DELETE FROM rooms WHERE code=?',p.code);res.setHeader('Set-Cookie',cookie('',0));broadcast(p.code);return json(res,200,{state:null});}
if(route!=='api/command'||!Object.hasOwn(commands,d.command))return json(res,404,{error:'Not found'});
advance(p.code);const r=room(p.code),e=engine(r);const current=e.view(p.id);
// A planning submission may cross day -> vote -> warning, but never night,
// a new day, or a rematch. Other commands retain strict phase-version checks.
const planning=['day','vote','vote_warning'];
const sameGame=Object.hasOwn(d,'gameId')&&d.gameId===current.gameId;
const safePlanning=Number.isInteger(d.phaseVersion)&&d.phaseVersion<r.phase_version&&['action','faction','predict'].includes(d.command)&&sameGame&&d.day===current.day&&planning.includes(d.phase)&&planning.includes(current.phase);
if((Object.hasOwn(d,'gameId')&&!sameGame)||(d.phaseVersion!==r.phase_version&&!safePlanning))return json(res,409,{error:'Phase or game changed; please select again',state:view(p)});
commands[d.command](e,p.id,{...d,serverCode:p.code});tx(()=>save(r,e));broadcast(p.code);return json(res,200,{state:view(p)});
}catch(e){if(!res.headersSent)json(res,400,{error:'Invalid or unavailable action'});else res.end();}});
server.requestTimeout=10000;server.headersTimeout=10000;
if(process.env.HTTP_ONLY_TEST!=='1'){
const {WebSocketServer}=await import('ws');const wss=new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{const p=session(req);if(req.url!==BASE+'ws'||req.headers.origin!==origin||!p||sockets.size>=100){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}wss.handleUpgrade(req,socket,head,s=>{s.pid=p.id;s.code=p.code;s.live=true;sockets.add(s);s.on('error',()=>s.terminate());s.on('close',()=>sockets.delete(s));s.on('pong',()=>s.live=true);s.on('message',()=>s.close(1008,'Use HTTP commands'));try{s.send(JSON.stringify({type:'state',state:view(p)}));}catch{s.terminate();}});});
setInterval(()=>{for(const s of sockets){if(!s.live){s.terminate();continue;}s.live=false;s.ping();}},30000).unref();}
setInterval(()=>{for(const r of all('SELECT code FROM rooms WHERE expires>?',Date.now()))try{advance(r.code);}catch{console.error('Phase processing failed');}},250).unref();setInterval(cleanup,60000).unref();cleanup();
server.listen(port,'127.0.0.1',()=>console.log('MAFIA listening'));

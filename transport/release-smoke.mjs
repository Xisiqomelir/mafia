import {fileURLToPath} from 'node:url';
// Test the assembled release (no installed prior versions, no production DB).
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {once} from 'node:events';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'mafia-release-')),dbPath=join(dir,'test.sqlite'),port=Number(process.env.MAFIA_RELEASE_TEST_PORT||33214),origin=`http://127.0.0.1:${port}`,base=origin+'/mafia/';
const proc=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{env:{...process.env,PORT:String(port),PUBLIC_ORIGIN:origin,DB_PATH:dbPath,HTTP_ONLY_TEST:'1',ENGINE_DIR:fileURLToPath(new URL('../engine/',import.meta.url))},stdio:['ignore','pipe','inherit']});
const request=async(path,data,cookie)=>{const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'Content-Type':'application/json',Origin:origin}),...(cookie?{Cookie:cookie}:{})},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(5000)});return {r,cookie:r.headers.get('set-cookie')?.split(';')[0],data:r.headers.get('content-type')?.includes('json')?await r.json():await r.arrayBuffer()};};
const post=async(path,data,cookie)=>{const result=await request(path,data,cookie);assert.equal(result.r.status,200,`${path}: ${JSON.stringify(result.data)}`);return result;};
const getState=async c=>(await request('api/state',undefined,c.cookie)).data.state;
const cmd=async(c,command,args={})=>post('api/command',{command,phaseVersion:(await getState(c)).phaseVersion,...args},c.cookie);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let db;
try{
 await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('Test server exited')})]);
 const index=await request('');assert.equal(index.r.status,200);assert.match(index.r.headers.get('cache-control'),/no-store/);const html=Buffer.from(index.data).toString();assert.match(html,/MAFIA v0\.8\.0/);
 for(const [ext,type] of [['js','text/javascript'],['css','text/css']]){const bytes=readFileSync(new URL(`./ui/ui.${ext}`,import.meta.url));const hash=createHash('sha256').update(bytes).digest('hex').slice(0,16);const path=`ui.${hash}.${ext}`;assert(html.includes('/mafia/'+path));const asset=await request(path);assert.equal(asset.r.status,200);assert.match(asset.r.headers.get('cache-control'),/immutable/);assert(asset.r.headers.get('content-type').startsWith(type));assert.deepEqual(Buffer.from(asset.data),bytes);assert.equal((await fetch(base+path,{method:'HEAD'})).status,200);}
 assert.equal((await request('registry/roles/cop.json')).r.status,403);assert.equal((await request('api/revealed-card/nonexistent')).r.status,401);
 const host=await post('api/create',{name:'Host'});const code=host.data.state.code,clients=[];
 for(let i=0;i<5;i++)clients.push(await post('api/join',{name:`P${i}`,code}));
 const ids=clients.map(c=>c.data.state.game.me.id);const hostId=host.data.state.game.me.id;
 await cmd(host,'configure',{seats:5,useDefaults:true});for(const id of ids)await cmd(host,'nominate',{target:id});await cmd(host,'start');
 assert.equal((await getState(clients[0])).game.opening.endsAt-(await getState(clients[0])).game.opening.startsAt,5000);
 assert.equal((await request('api/my-card',undefined,clients[0].cookie)).r.status,200);assert.equal((await request('api/revealed-card/'+ids[1],undefined,clients[0].cookie)).r.status,404);
 db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=5000');
 function edit(fn){db.exec('BEGIN IMMEDIATE');try{const row=db.prepare('SELECT state FROM rooms WHERE code=?').get(code);const s=JSON.parse(row.state);fn(s);db.prepare('UPDATE rooms SET state=?, rev=rev+1, phase_version=phase_version+1 WHERE code=?').run(JSON.stringify(s),code);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}
 function setDay(s,roles){Object.assign(s,{phase:'day',day:1,deadline:Date.now()+60000,events:[],votes:{},voteOrder:[],actions:{},preferences:{},predictions:{},queuedActions:{},queuedPreferences:{},queuedPredictions:{},drawVotes:{},invalidatedActions:{},invalidatedPreferences:{},winner:null,noLynchCount:0,startedAt:Date.now()-1000,nightHistory:[],auditComplete:true});delete s.endedAt;delete s.drawReason;delete s.cinema;delete s.cinemaNext;delete s.pendingCinema;for(let i=0;i<ids.length;i++){const p=s.players.find(p=>p.id===ids[i]);p.role=roles[i]||'townie';p.alive=Boolean(roles[i]);p.reports=[];p.lastProtect=null;delete p.fakeclaim;}}
 edit(s=>setDay(s,['cop','townie','townie','doctor','mafia_goon']));
 assert.equal((await getState(clients[0])).game.me.role.description,'Investigate a target and find out their alignment');await cmd(clients[0],'action',{kind:'investigate',target:ids[4]});await cmd(clients[3],'action',{kind:'protect',target:ids[1]});await cmd(clients[4],'faction',{actor:ids[4],target:ids[1]});await cmd(host,'predict',{target:ids[1]});
 let v=(await getState(clients[0])).game;assert.equal(v.phase,'day');assert.equal(v.me.actions[0].submitted,true);assert.equal(v.me.reports.length,0);assert.equal((await getState(clients[1])).game.me.actions.length,0);assert(!Object.hasOwn((await getState(host)).game,'preferences'));assert(!Object.hasOwn((await getState(host)).game,'postgame'));
 for(const c of clients.slice(0,3))await cmd(c,'vote',{target:'NO_LYNCH'});
 for(let i=0;i<25;i++){v=(await getState(clients[0])).game;if(v.day===2)break;await delay(100);}
 assert.equal(v.day,2);assert.equal(v.phase,'day');assert.equal(v.me.reports[0].message,'P4 is Mafia.');assert.equal(v.me.actions[0].submitted,false);assert.equal((await getState(host)).game.leaderboard[0].score,0);
 // In a real authenticated game state, no draw until all three consent. Use a
 // deterministic fixture here; the engine suite covers the full death sequence.
 edit(s=>setDay(s,['town_jailkeep','mafia_goon','serial_killer',null,null]));
 assert.equal((await getState(clients[0])).game.me.drawAgreement,false);assert(!Object.hasOwn((await getState(host)).game.me,'drawAgreement'));assert(!Object.hasOwn((await getState(clients[3])).game.me,'drawAgreement'));
 await cmd(clients[0],'agreeDraw',{agree:true});await cmd(clients[1],'agreeDraw',{agree:true});assert.equal((await getState(host)).game.phase,'day');await cmd(clients[2],'agreeDraw',{agree:true});
 v=(await getState(host)).game;assert.equal(v.phase,'game_over');assert.equal(v.winner,'draw');assert(v.ending.lines[0].includes('Three survivors'));assert.equal(v.ending.totalMs,20000);assert.equal(v.ending.winners.length,0);assert.equal(v.finalRoles.length,5);assert.equal((await request('api/revealed-card/'+ids[1],undefined,host.cookie)).r.status,200);
 await post('api/destroy',{},host.cookie);assert.equal((await getState(host)),null);
 console.log('PASS: fresh assembled release, versioned assets/headers/HEAD, private cards, real authenticated pre-lock and night resolution, draw consent/cinematic data');
}finally{db?.close();if(proc.exitCode===null){proc.kill();await once(proc,'exit');}rmSync(dir,{recursive:true,force:true});}

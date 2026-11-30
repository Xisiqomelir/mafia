import {fileURLToPath} from 'node:url';
import {WebSocket} from 'ws';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'mafia-ws-')), base='http://127.0.0.1:33212';
const proc=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{env:{...process.env,ENGINE_DIR:fileURLToPath(new URL('../engine/',import.meta.url)),PORT:'33212',PUBLIC_ORIGIN:base,DB_PATH:join(dir,'test.sqlite'),HTTP_ONLY_TEST:'0'}});const sockets=[];
async function post(route,data,cookie){const r=await fetch(base+'/mafia/api/'+route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(data)});assert.equal(r.status,200);return {cookie:r.headers.get('set-cookie')?.split(';')[0],state:(await r.json()).state};}
function connect(c){return new Promise((resolve,reject)=>{const w=new WebSocket(base.replace('http','ws')+'/mafia/ws',{headers:{Cookie:c.cookie,Origin:base}});sockets.push(w);const timer=setTimeout(()=>reject(Error('Socket timeout')),10000);w.once('error',reject);w.on('message',buf=>{w.last=JSON.parse(buf).state;if(w.last){clearTimeout(timer);resolve(w);}});});}
try{await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('Server exited')})]);const h=await post('create',{name:'Host'}), clients=[h];for(let i=1;i<100;i++)clients.push(await post('join',{code:h.state.code,name:'P'+i}));await assert.rejects(post('join',{code:h.state.code,name:'Overflow'}));await Promise.all(clients.map(connect));await post('command',{command:'configure',phaseVersion:0,useDefaults:true,seats:17},h.cookie);const wait=Date.now()+10000;while(sockets.some(w=>w.last?.game.phase!=='recruitment')){if(Date.now()>wait)throw Error('Broadcast timeout');await new Promise(r=>setTimeout(r,20));}for(let i=0;i<100;i++)assert.equal(sockets[i].last.game.me.id,clients[i].state.game.me.id);console.log('PASS: 100 WebSocket clients, personalized state, phase broadcast');}finally{for(const w of sockets)w.terminate();if(proc.exitCode===null){proc.kill();await once(proc,'exit');}rmSync(dir,{recursive:true,force:true});}

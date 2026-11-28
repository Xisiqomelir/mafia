// Temporary authenticated lobby verifies actual transport and proxy WebSocket.
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
const base=process.argv[2];if(!base)throw Error('Provide a public origin or localhost origin');
const origin=process.argv[3]||base;
let cookie,w;
async function post(route,data){const r=await fetch(base+'/mafia/api/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];assert.equal(r.status,200,`${route}: ${r.status}`);return r.json();}
try{const {state}=await post('create',{name:'Release verification'});await new Promise((resolve,reject)=>{w=new WebSocket(base.replace(/^http/,'ws')+'/mafia/ws',{headers:{Origin:origin,Cookie:cookie},handshakeTimeout:10000});const timer=setTimeout(()=>reject(Error('WebSocket timeout')),10000);w.once('error',e=>{clearTimeout(timer);reject(e)});w.once('message',raw=>{clearTimeout(timer);try{const d=JSON.parse(raw);assert.equal(d.type,'state');assert.equal(d.state.code,state.code);assert.equal(d.state.game.me.id,state.game.me.id);resolve();}catch(e){reject(e);}});});console.log('PASS: authenticated live WebSocket and session');}finally{w?.terminate();if(cookie)await post('destroy',{});}

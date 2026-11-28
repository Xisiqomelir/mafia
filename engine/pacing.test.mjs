import test from 'node:test';import assert from 'node:assert/strict';import {Engine} from './pacing.mjs';
function fixture(roles,phase='day'){
 let now=0;const e=new Engine('h',{now:()=>now,rng:()=>0});
 Object.assign(e.s,{players:roles.map((role,i)=>({id:'p'+i,name:'P'+i,role,active:true,alive:true,reports:[],score:0,hiddenScore:0,shots:2})),phase,day:1,timers:{day:180,vote:30,night:60,warning:10},deadline:60000});
 e.s.players.push({id:'h',name:'Host',role:'observer',active:false,alive:false,score:0,hiddenScore:0,reports:[]});
 return {e,clock:()=>now,step:()=>{now=e.s.deadline;assert(e.tick());},move:t=>{now=t;}};
}
function hammer(e,target,ids){for(const i of ids)e.vote('p'+i,target);}
test('observer verdict exactly 10 seconds; cop mislynch to parity goes directly to game over after flip',()=>{
 const {e,step,clock}=fixture(['cop','townie','townie','mafia_goon','mafia_roleblocker']);
 hammer(e,'p0',[1,3,4]);assert.equal(e.s.phase,'observer_verdict');assert.equal(e.s.deadline-clock(),10000);e.predict('h','Town');step();assert.equal(e.s.phase,'lynch_reveal');assert.equal(e.s.deadline-clock(),3000);step();assert.equal(e.s.phase,'cinematic');assert.equal(e.s.cinemaNext.phase,'game_over');assert.equal(e.s.deadline-clock(),7000);assert.equal(e.view('h').cinematic.role,'Cop');assert(!e.view('h').winner);step();assert.equal(e.s.phase,'game_over');assert.equal(e.s.winner,'mafia');assert.equal(e.s.deadline,null);assert.equal(e.view('h').finalRoles.length,5);assert.equal(e.view('h').leaderboard[0].score,1);assert.throws(()=>e.faction('p3','p3','p1'));assert.equal(e.s.events.filter(x=>x.type==='death').length,1);
});
test('with independent alive at total parity, game continues after lynch',()=>{
 const {e,step}=fixture(['cop','townie','mafia_goon','mafia_roleblocker','serial_killer']);hammer(e,'p0',[1,2,3]);step();step();step();assert.equal(e.s.phase,'night');assert.equal(e.s.winner,null);
});
test('night closes immediately only after all required personal actions and faction preferences; observer cannot delay',()=>{
 const {e,clock}=fixture(['doctor','cop','townie','townie','mafia_goon','mafia_roleblocker','serial_killer'],'night');
 e.action('p0','protect',null);e.action('p1','investigate','p4');e.faction('p4','p4','p2');e.faction('p5','p4','p2');e.action('p5','roleblock',null);assert.equal(e.s.phase,'night');assert(!e.nightReady());e.action('p6','kill','p3');assert.equal(e.s.phase,'cinematic');assert.equal(clock(),0);assert.equal(e.s.events.filter(x=>x.type==='death').length,2);assert.equal(e.player('p1').reports[0].message,'P4 is Mafia.');assert.throws(()=>e.predict('h','p2'));
});
test('no personal night actions: unanimous faction submissions close night; explicit faction abstention works',()=>{
 const {e,step}=fixture(['townie','townie','townie','townie','mafia_goon'],'night');e.faction('p4',null,null);assert.equal(e.view('h').morning.count,0);step();assert.equal(e.s.phase,'day');assert.equal(e.s.day,2);assert(e.s.events.some(x=>x.type==='peaceful_night'));
});
test('missing required action preserves configured night and warning deadline; final action during warning closes early',()=>{
 const {e,step,clock}=fixture(['doctor','townie','townie','townie','mafia_goon'],'night');e.faction('p4','p4','p2');assert.equal(e.tick(),false);step();assert.equal(e.s.phase,'night_warning');assert.equal(e.s.deadline-clock(),10000);e.action('p0','protect','p2');assert.equal(e.view('h').morning.count,0);step();assert.equal(e.s.phase,'day');assert.equal(e.s.day,2);assert(e.s.events.some(x=>x.type==='peaceful_night'));
});
test('warning expiry randomises if required action never arrives',()=>{
 const {e,step}=fixture(['doctor','townie','townie','townie','mafia_goon'],'night');step();assert.equal(e.s.phase,'night_warning');step();assert.notEqual(e.s.phase,'night_warning');assert.equal(e.s.actions.p0.kind,'protect');
});
test('ready restored snapshot resolves without another submission',()=>{
 const {e,clock}=fixture(['doctor','townie','townie','townie','mafia_goon'],'night');e.s.actions.p0={actor:'p0',kind:'protect',target:null};e.s.preferences.p4={actor:'p4',target:'p2'};const restored=new Engine('h',{state:e.snapshot(),now:clock,rng:()=>0});assert(restored.tick());assert.equal(restored.s.phase,'cinematic');
});
test('terminal night restored from an older snapshot cannot process another NK',()=>{
 const {e}=fixture(['townie','townie','mafia_goon','mafia_roleblocker'],'night');assert(e.tick());assert.equal(e.s.phase,'game_over');assert.equal(e.s.winner,'mafia');assert.equal(e.s.events.length,0);
});
test('mandatory Vengeful retaliation is not bypassed by parity guard',()=>{
 const {e,step}=fixture(['vengeful_townie','townie','townie','mafia_goon','mafia_roleblocker']);hammer(e,'p0',[1,3,4]);step();step();step();assert.equal(e.s.phase,'retaliation');assert.equal(e.tick(),false);e.retaliate('p0','p3');step();step();assert.equal(e.s.phase,'night');assert.equal(e.s.winner,null);
});
test('both night kills are resolved atomically before victory; cinema runs before final roster',()=>{
 const {e,step}=fixture(['townie','townie','townie','mafia_goon','serial_killer'],'night');e.faction('p3','p3','p0');e.action('p4','kill','p3');assert.equal(e.s.phase,'cinematic');assert.equal(e.s.events.filter(x=>x.type==='death').length,2);assert(!e.view('h').finalRoles);step();step();step();step();step();assert.equal(e.s.phase,'day');assert.equal(e.s.winner,null);
});

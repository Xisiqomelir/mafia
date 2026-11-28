import {randomUUID} from 'node:crypto';
import {Engine as Pacing,DEFAULTS} from './pacing.mjs';
export {DEFAULTS};
const DAY=['day','vote','vote_warning'];
export function isThreeWayStalemate(players){const living=players.filter(p=>p.active&&p.alive);return living.length===3&&living.some(p=>p.role==='town_jailkeep')&&living.some(p=>p.role==='serial_killer')&&living.some(p=>['mafia_goon','mafia_roleblocker','godfather'].includes(p.role));}
const endings={
 mafia:{theme:'mafia',lines:['The town is descending into violence and madness.','You cower in fear, horrified at what your city has become,','and are terrified to realize, as you look over at the other survivors, that...'],headline:'THE MAFIA CONTROL THE CITY.',alignment:'mafia'},
 serial_killer:{theme:'independent',lines:['The streets run red, and the last screams fade into silence.','The bloodshed is over only because so few remain alive.','As you stare at the carnage, you realize, far too late, that...'],headline:'THE CITY BELONGS TO A MONSTER.',alignment:'independent'},
 town:{theme:'town',lines:['Dawn breaks over a city that refused to surrender.','The bells ring, doors reopen, and the streets fill with celebration.','Remember those who fell. Honour those who fought. Today, we celebrate our heroes...'],headline:'THE TOWN HAS PREVAILED!',alignment:'town'},
 draw:{theme:'draw',lines:['The streets are silent. Nobody is left alive.','Nobody? Wait. What?','According to the rules, this should be impossible. Technically, we cannot be experiencing this.'],headline:'DRAW — YOU ALL LOST.',alignment:null}
};
export class Engine extends Pacing {
 agreeDraw(id,agree){this.timely();this.living(id);const living=this.s.players.filter(p=>p.active&&p.alive);if(!DAY.includes(this.s.phase)||living.length!==3||typeof agree!=='boolean')throw Error('Draw unavailable');
  const votes=this.s.drawVotes??={};if(agree)votes[id]=true;else delete votes[id];
  if(living.every(p=>votes[p.id]===true)&&isThreeWayStalemate(this.s.players)){this.s.drawReason='stalemate';this.s.winner='draw';this.s.mobPredictions={};this.s.queuedActions={};this.s.queuedPreferences={};this.s.queuedPredictions={};this.s.events.push({type:'draw',day:this.s.day,text:'The final three survivors unanimously agreed to a stalemate.'});this.phase('game_over',null);}
 }

 start(id){super.start(id);this.s.gameId=randomUUID();this.s.startedAt=this.now();this.s.nightHistory=[];this.s.auditComplete=true;}
 markEnding(){if(this.s.phase==='game_over'&&this.s.endedAt==null){this.s.endedAt=this.now();return true;}return false;}
 phase(p,seconds){super.phase(p,seconds);this.markEnding();}
 tick(){const changed=super.tick();return this.markEnding()||changed;}
 view(id){const v=super.view(id),s=this.s;v.gameId=s.gameId??(s.startedAt==null?null:'legacy-'+s.startedAt);
 if(DAY.includes(v.phase)&&v.me.active&&v.me.alive&&v.players.filter(p=>p.active&&p.alive).length===3)v.me.drawAgreement=Boolean(s.drawVotes?.[id]);
 if(v.phase==='briefing')v.opening={startsAt:s.deadline-60000,endsAt:s.deadline-55000,lines:['Every city has its secrets.','Behind familiar faces lie unfamiliar intentions.','Trust is a luxury you cannot afford.','Welcome to MAFIA.']};
 if(v.phase!=='game_over')return v;
 const ending=v.winner==='draw'&&s.drawReason==='stalemate'?{...endings.draw,lines:['Three survivors. Three opposing allegiances. No one dares make the next move.','Wait. What? You have actually negotiated a stalemate?','According to the rules, this should be exceedingly rare. And yet, somehow, here we are.']}:endings[v.winner]??endings.draw;const winners=(v.finalRoles??[]).filter(p=>p.alignment===ending.alignment);
 v.ending={theme:ending.theme,lines:[...ending.lines],headline:ending.headline,winners,startsAt:s.endedAt??null,textMs:7000,totalMs:20000};
 const history=s.nightHistory??[];const flips=s.events.filter(e=>e.type==='death');const lynches=s.events.filter(e=>e.type==='lynch_announcement');const lynchFlips=lynches.map(e=>flips.find(f=>f.id===e.id)).filter(Boolean);
 v.postgame={complete:s.auditComplete===true,history:structuredClone(history),stats:{durationMs:s.startedAt!=null&&s.endedAt!=null?Math.max(0,s.endedAt-s.startedAt):null,days:s.day,correctLynches:lynchFlips.filter(e=>e.alignment!=='town').length,mislynches:lynchFlips.filter(e=>e.alignment==='town').length,noLynches:s.events.filter(e=>e.type==='no_lynch').length,nightDeaths:history.reduce((n,h)=>n+h.deaths.length,0),livesSaved:history.reduce((n,h)=>n+h.saved.length,0),survivors:v.finalRoles.filter(p=>p.alive).length}};
 return structuredClone(v);}
}

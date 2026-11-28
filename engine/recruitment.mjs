import {Engine as Cinematic,DEFAULTS} from './cinematic.mjs';
export {DEFAULTS};
const check=(x,msg='Invalid action')=>{if(!x)throw Error(msg);};
export class Engine extends Cinematic {
 constructor(host,opts={}){super(host,opts);for(const p of this.s.players)delete p.country;if(this.s.phase==='recruitment'&&this.s.nominee){const p=this.player(this.s.nominee);if(!p.active&&this.s.recruitOrder.length<this.s.seats){p.active=true;this.s.recruitOrder.push(p.id);}this.s.nominee=null;}}
 join(id,name){super.join(id,name,'unused');delete this.player(id).country;}
 nominate(id,target){check(this.s.phase==='recruitment');const order=this.s.recruitOrder;check(id===this.s.host||id===order.at(-1));const p=this.player(target);check(!p.active&&order.length<this.s.seats);p.active=true;order.push(target);this.s.nominee=null;}
 accept(){throw Error('Nominations are immediate');}
 removeRecruit(id,target){this.host(id);check(this.s.phase==='recruitment');const p=this.player(target);check(p.active);p.active=false;this.s.recruitOrder=this.s.recruitOrder.filter(x=>x!==target);}
 rematch(id,connected){this.host(id);check(this.s.phase==='game_over');const {host,timers,seats}=this.s;const roster=this.s.players.filter(p=>connected.includes(p.id));const fresh=new Engine(host,{rng:this.rng,now:this.now});for(const p of roster)fresh.join(p.id,p.name);fresh.configure(host,timers,seats);this.s=fresh.snapshot();}
 view(id){const v=super.view(id);for(const p of v.players)delete p.country;return v;}
}

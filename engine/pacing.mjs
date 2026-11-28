import {Engine as Recruitment,DEFAULTS} from './recruitment.mjs';
import {victory} from './engine.mjs';
export {DEFAULTS};
const NIGHT=new Set(['night','night_warning']);
const PLAY=new Set(['day','vote','vote_warning','night','night_warning']);
export class Engine extends Recruitment {
  // Normalise before the cinematic layer queues its continuation.
  phase(p,seconds){
    if(p==='observer_verdict')seconds=10;
    if(this.s.day>0 && PLAY.has(p)){
      const winner=victory(this.s);
      if(winner){this.s.winner=winner;p='game_over';seconds=null;}
    }
    super.phase(p,seconds);
  }
  // Never interrupt a flip, an observer verdict, or mandatory retaliation.
  settleTerminal(){
    if(!PLAY.has(this.s.phase)||this.s.cinema||this.s.pendingCinema?.length)return false;
    const winner=victory(this.s);
    if(!winner)return false;
    this.s.winner=winner;this.phase('game_over',null);return true;
  }
  nightReady(){
    if(!NIGHT.has(this.s.phase))return false;
    if(!this.required().every(({id,kind})=>Object.hasOwn(this.s.actions,id)&&this.s.actions[id].kind===kind))return false;
    // Each living Mafia member supplies a preference, including explicit abstention.
    // The existing factional plurality/tie-break logic remains authoritative.
    return this.s.players.filter(p=>p.active&&p.alive&&this.roleDefinition(p).alignment==='mafia').every(p=>Object.hasOwn(this.s.preferences,p.id));
  }
  resolveReady(){
    if(this.settleTerminal())return true;
    if(!this.nightReady())return false;
    this.resolve();return true;
  }
  action(...args){super.action(...args);this.resolveReady();}
  faction(...args){super.faction(...args);this.resolveReady();}
  tick(){
    if(this.resolveReady())return true;
    const changed=super.tick();
    // A cinematic continuation calls the base phase method directly. Recheck
    // before the transport can commit or broadcast an unintended gameplay phase.
    return this.settleTerminal()||changed;
  }
}

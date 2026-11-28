import {Engine as Base,DEFAULTS,REVEAL_LETTERS} from './engine.mjs';
export {DEFAULTS};
// Deaths are committed atomically by the original resolver; only their public presentation is staged.
export class Engine extends Base {
  noLynch(){
    this.s.events.push({type:"no_lynch",day:this.s.day,text:"No Lynch."});
    super.noLynch();
  }
  kill(id,flavour=null){
    super.kill(id,flavour);
    (this.s.pendingCinema??=[]).push({index:this.s.events.length-1,skipSuspense:this.s.phase==='lynch_reveal'});
  }
  resolve(){
    // The authoritative resolver still commits the complete night atomically.
    this.morningNight=this.s.day;
    try{return super.resolve();}finally{delete this.morningNight;}
  }
  phase(p,secs){
    const morning=this.morningNight!==undefined|| (this.s.phase==='briefing'&&p==='day');
    if((morning||this.s.pendingCinema?.length) && p!=='cinematic'){
      const queue=(this.s.pendingCinema??=[]).splice(0);
      this.s.cinemaNext={phase:p,seconds:secs};
      this.s.cinema={queue,position:0,stage:'suspense'};
      if(morning){
        const first=this.morningNight===undefined;
        this.s.cinema.morning={day:first?this.s.day:this.morningNight+1,count:queue.length,first};
        this.s.cinema.stage='morning';this.s.phase='cinematic';this.s.deadline=this.now()+4000;return;
      }
      this.startCinema();return;
    }
    super.phase(p,secs);
  }
  /* continuation is kept separate from presentation so the next full timer starts here. */
  finishCinema(){
    const next=this.s.cinemaNext;delete this.s.cinema;delete this.s.cinemaNext;
    super.phase(next.phase,next.seconds);return true;
  }
  startCinema(){
    const c=this.s.cinema, item=c.queue[c.position];
    c.stage=item.skipSuspense?'card':'suspense';
    this.s.phase='cinematic';this.s.deadline=this.now()+(c.stage==='card'?7000:3000);
  }
  tick(){
    if(this.s.phase!=='cinematic')return super.tick();
    if(this.now()<this.s.deadline)return false;
    const c=this.s.cinema;
    if(c.stage==='morning'){if(c.queue.length){this.startCinema();return true;}return this.finishCinema();}
    if(c.stage==='suspense'){c.stage='card';this.s.deadline=this.now()+7000;return true;}
    if(++c.position<c.queue.length){this.startCinema();return true;}
    return this.finishCinema();
  }
  view(id){
    const v=super.view(id),c=this.s.cinema;
    if(c){
      const item=c.queue[c.position],event=item?this.s.events[item.index]:null;
      const hidden=new Set(c.queue.slice(c.position+(c.stage==='card'?1:0)).map(x=>x.index));
      const hiddenIds=new Set([...hidden].map(i=>this.s.events[i].id));
      v.events=v.events.filter((_,i)=>!hidden.has(i));
      for(const p of v.players)if(hiddenIds.has(p.id))p.alive=true;
      if(hiddenIds.has(id))v.me.alive=true;
      // Reports and scores may indirectly expose pending death/role information.
      delete v.me.reports;v.leaderboard=[];delete v.team;delete v.chat;delete v.preferences;
      if(c.stage==='morning'){v.morning={...c.morning,startsAt:this.s.deadline-4000,endsAt:this.s.deadline};return v;}
      v.cinematic={id:event.id,flavour:event.flavour??this.deathText(event),stage:c.stage,startsAt:this.s.deadline-(c.stage==='card'?7000:3000),endsAt:this.s.deadline,letterOffsetsMs:[...REVEAL_LETTERS]};
      if(c.stage==='card')Object.assign(v.cinematic,{role:event.role,alignment:event.alignment});
    }
    if(v.phase==='game_over'){
      delete v.preferences;delete v.team;delete v.chat;
      v.finalRoles=this.s.players.filter(p=>p.active).map(p=>{const d=this.roleDefinition(p);return {id:p.id,role:d.name,alignment:d.alignment,alive:p.alive};});
    }
    return v;
  }
  deathText(event){
    const shot=this.s.events.slice(0,this.s.events.indexOf(event)).findLast(x=>x.type==='shot'&&x.target===event.id);
    if(shot)return 'was shot.';
    if(this.s.lynch===event.id)return 'has been lynched.';
    if(this.s.lynch&&this.player(this.s.lynch).role==='vengeful_townie')return 'was killed in retaliation.';
    return 'has died.';
  }
  // Use the original private role projection, never accept a role or filename from a client.
  roleDefinition(p){const v=super.view(p.id);return v.me.role;}
  revealedCard(viewer,target){
    this.player(viewer);const p=this.player(target);if(!p.active)throw Error('Unavailable');
    const v=this.view(viewer);
    if(v.phase!=='game_over'&&!v.events.some(e=>e.type==='death'&&e.id===target))throw Error('Unavailable');
    return super.cardAsset(target);
  }
}

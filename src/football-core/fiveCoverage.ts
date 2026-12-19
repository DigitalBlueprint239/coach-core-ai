import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import type { Yards } from './types';
import { fiveStudyNames } from './fiveStudy';

// Staff examples, 4–3 Over only. All reads are of releases on this snap.
// Nothing here sees the coach's progression, eventual target or throw result.
export type FiveReaction = {
  job:string;
  first:string;
  trigger:string;
  next:string;
};
type Zone = 'hook'|'flat'|'middle'|'deep';
type Points = Record<string,Yards>;
const constrain=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(n,hi));
const capped=(x:number,y:number,limit:number)=>{
  const scale=limit/Math.max(limit,Math.hypot(x,y));
  return {x:x*scale,y:y*scale};
};

export function fiveCoverage(play:PlayDocV4,mikeRush:boolean,inside:(x:number,margin:number)=>number){
  if(!fiveStudyNames(play))return;
  const strong=play.formation.strength==='right'?1:-1;
  const two=play.defense!.coverageId==='cover-2';
  const hank=play.concept!.id==='hank';
  const player=(role:string)=>play.players.find(p=>p.role===role)!;
  const third=player(hank?'TE':'RB');
  // #2 weak is the swing out of the backfield on Hank. Empty places the
  // back in the strong seam and makes H the weak short threat instead.
  function sideOf(role:string){
    const weak=role==='CB-W'||role==='WILL'||role==='FS'&&two;
    const side=weak?-strong:strong;
    const one=player(weak?'X':'Z');
    const second=player(hank?weak?'RB':'H':weak?'H':'Y');
    return {one,second,side};
  }
  function fit(p:DefenderV4,task:Zone):{key:PlayPlayerV4;reaction:FiveReaction}{
    const {one,second}=sideOf(p.role);
    if(task==='middle')return {key:third,reaction:{job:'Deep middle',
      first:'Stay on top of both seams.',trigger:'As '+third.role+' releases inside',
      next:'Lean to the seam without giving up the post.'}};
    if(task==='deep')return {key:one,reaction:{job:two?'Deep half':'Outside third',
      first:'Cap the vertical release of '+one.role+'.',trigger:'When '+one.role+' turns inside',
      next:'Close from depth. Keep the route in front.'}};
    if(task==='flat')return {key:second,reaction:two?{job:'Flat defender',
      first:'Sink outside '+one.role+' while reading '+second.role+'.',
      trigger:'When '+second.role+' threatens the flat',next:'Break downhill with outside leverage.'}:
      {job:'Curl to flat',first:'Read '+second.role+' and expand under '+one.role+'.',
        trigger:'When '+second.role+' runs short',next:'Hold the curl first. Rally downhill on the throw.'}};
    if(p.role==='MIKE'||p.role==='SAM'&&(mikeRush||!hank))return {key:third,reaction:{
      job:p.role==='MIKE'?'Middle hook':'Strong hook',
      first:mikeRush?'Replace MIKE inside.':'Read the inside release of '+third.role+'.',
      trigger:hank?'As TE crosses toward the ball':'When RB pushes up the seam',
      next:hank?'Squeeze the sit over the ball.':'Stay inside the curl and protect the throwing lane.'}};
    return {key:one,reaction:{job:'Hook to curl',
      first:'Gain depth inside '+second.role+'.',
      trigger:'When '+second.role+' widens',next:'Expand under '+one.role+' and squeeze the curl.'}};
  }
  function landmark(p:DefenderV4,task:Zone,now:Points){
    const {one,second,side}=sideOf(p.role);
    const outside=now[one.id],short=now[second.id],inner=now[third.id];
    const stem=one.at.x*side;
    const width=outside.x*side;
    const point=(x:number,y:number)=>({x:inside(side*x,1.15),y});
    const widen=side*(short.x-second.at.x);
    // The high player keeps a cushion through the stem, then settles
    // downhill only after the outside receiver actually breaks inside.
    if(task==='middle')return point(constrain(inner.x*side*.38,-3,3),Math.max(14.5,inner.y+5));
    if(task==='deep'){
      const turned=width<stem-.12;
      if(two)return point(width-3.5,turned?outside.y+2.55:Math.max(13.5,outside.y+3));
      return point(width-.65,turned?outside.y+1.1:Math.max(10.6,outside.y+2.75));
    }
    const curl=width-1.95;
    if(task==='flat'){
      if(!two)return point(widen<.6?stem-4:curl,constrain(outside.y+.5,6,8.7));
      const nearFlat=short.x*side>stem-2.6;
      if(!nearFlat)return point(stem+1.3,constrain(outside.y+1,5.4,8));
      return point(Math.max(stem-.3,short.x*side+.38),Math.max(2,short.y+1.04));
    }
    // In the three-underneath variation SAM must replace the inside
    // help whenever MIKE is picked up on a pressure.
    if(p.role==='MIKE'||p.role==='SAM'&&(mikeRush||!hank)){
      if(hank)return mikeRush?point(1.62,6.95):point(inner.x*side>5?1:-1.04,6.35);
      const mike=p.role==='MIKE';
      return point(mike?3.65:6.6,constrain(inner.y+(mike?1.95:-.85),6,8.1));
    }
    // Expand the hook when #2 is out, keeping underneath leverage on #1.
    const zone=two?curl:Math.min(curl-4,stem*.58);
    return point(widen<1.25?stem*.53:zone,constrain(outside.y+.35,6,8));
  }

  // Construct the coverage tracks once at the pocket's fixed sample rate.
  // Velocity is retained only during construction, never on playback or seek.
  const velocity=new Map<string,Yards>();
  function step(p:DefenderV4,task:Zone,now:Points,prev:Yards,hz:number){
    const target=landmark(p,task,now);
    const prior=velocity.get(p.id)??{x:0,y:0};
    const desired=capped(3.6*(target.x-prev.x),3.6*(target.y-prev.y),6.5);
    const delta=capped(desired.x-prior.x,desired.y-prior.y,16.5/hz);
    const v={x:prior.x+delta.x,y:prior.y+delta.y};
    velocity.set(p.id,v);
    return {x:prev.x+v.x/hz,y:prev.y+v.y/hz};
  }
  return {fit,step};
}

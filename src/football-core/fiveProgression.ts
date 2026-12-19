import {customPassBreak} from './customPass';
import type {PlayDocV4} from './playDocumentV4';
import type {ReadStep} from './finishTypes';
import type {Rehearsal} from './zoneRehearsal';
import type {PassDecision} from './passDecision';
import {teachingMotion} from './teachingMotion';
import {positionOnTrack,NOMINAL_SPEED_YD_PER_S} from './timelineV4';
import {lead, laneRoom} from './throwWindows';
import {receiverPath} from './passTarget';
import {isPassRusher} from './passFront';
import {gap} from './throwFlight';
import type {Yards} from './types';

// Illustrative staff timing, in rehearsal seconds. These are teaching clocks,
// not league rules or claims about how fast athletes can process a read.
export const fiveClock={sameSide:.20,crossField:.27,delivery:.18,base:2.85,addedRush:2.45};
type Snapshot={id:string;role:string;at:Yards;prior:Yards};
const lookBack=.20;

// Project the short movement already visible at the decision. Do not query
// a future defensive frame or consult the eventual catch/contest outcome.
function carry(d:Snapshot,seconds:number){
  const scale=Math.min(seconds/lookBack,1.5,1.7/Math.max(.001,gap(d.at,d.prior)));
  return {x:d.at.x+(d.at.x-d.prior.x)*scale,y:d.at.y+(d.at.y-d.prior.y)*scale};
}
export function closesWindow(defenders:Snapshot[],from:Yards,receiver:Yards,aim:Yards){
  for(const d of defenders){
    if(gap(receiver,d.at)<.95)return {keyId:d.id,reason:d.role+' is on the receiver.'};
    if(laneRoom(d.at,from,aim)<1.35)return {keyId:d.id,reason:d.role+' is in the throwing lane.'};
    if(laneRoom(carry(d,.25),from,aim)<1.35)return {keyId:d.id,reason:d.role+' is closing the lane.'};
  }
}

type Scan={decision?:PassDecision;hold?:string;steps:ReadStep[]};
export function fiveProgression(play:PlayDocV4,model:Rehearsal,order:string[],qbId:string):Scan{
  const drawn=play.concept?.id==='custom-pass@1';
  const defense=play.defense!,pocket=model.pass!;
  const rushers=defense.defenders.filter(d=>isPassRusher(defense,d));
  const rush=new Set(rushers.map(r=>r.id));
  const deadline=rush.size>4?fiveClock.addedRush:fiveClock.base;
  const steps:ReadStep[]=[];
  const stop=(detail:string):Scan=>({steps,hold:detail+' Secure the ball. No throw.'});
  let at=pocket.decision;
  let previous=0;
  for(const id of order){
    const player=play.players.find(p=>p.id===id), route=model.routes.find(r=>r.playerId===id);
    if(!player||!route)return {steps:[],hold:'Confirm all five receiver assignments.'};
    const side=Math.sign(player.at.x);
    if(steps.length)at+=side*previous<0?fiveClock.crossField:fiveClock.sameSide;
    previous=side;
    const release=at+fiveClock.delivery;
    if(release>deadline+1e-6)return stop('The '+deadline.toFixed(2)+' s staff release limit leaves no time for '+player.role+'.');
    const from=model.sample(at).positions[qbId];
    const now=teachingMotion(play,model,at,true).defense;
    const before=teachingMotion(play,model,at-lookBack,true).defense;
    const observed=defense.defenders.map(d=>({id:d.id,role:d.role,at:now[d.id],prior:before[d.id]}));
    const threat=observed.find(d=>rush.has(d.id)&&Math.min(gap(from,d.at),gap(from,carry(d,fiveClock.delivery)))<1.45);
    if(threat){
      const reason=threat.role+' closes the pocket before release.';
      steps.push({at,playerId:id,keyId:threat.id,open:false,reason});
      return stop(reason);
    }
    const {aim,arrival}=lead(receiverPath(play,route,model.jobs[id]?.title??'',release),from,release);
    const job=play.assignments.find(a=>a.playerId===id);
    const curl=job?.kind==='route'&&job.template?.routeId==='curl';
    const turn=curl?Math.max(...route.path.map(p=>p.y)):undefined;
    const early=turn!==undefined&&arrival<(route.startsAt??0)+(turn-route.path[0].y)/NOMINAL_SPEED_YD_PER_S;
    const cut=drawn?customPassBreak(route):undefined;
    const closed=drawn&&(!Number.isFinite(arrival)||aim.y<=from.y)?{reason:'The route does not offer a forward pass.'}:
      cut&&arrival<cut.time?{reason:'The ball would arrive before '+player.role+' clears the break.'}:
      early?{reason:'The ball would arrive before the curl breaks.'}:
      closesWindow(observed.filter(d=>!rush.has(d.id)),from,positionOnTrack(route,at),aim);
    if(closed){
      steps.push({at,playerId:id,open:false,...closed});
      continue;
    }
    // Name the nearby coverage, not a coach-installed conflict key. On
    // inside routes check the actual hook replacing the picked-up MIKE.
    const coverage=observed.filter(d=>!rush.has(d.id));
    const receiver=positionOnTrack(route,at);
    const mike=rushers.find(d=>d.role==='MIKE');
    const pickup=mike&&pocket.fits[mike.id]?.key?.role;
    const replace=pickup&&coverage.find(d=>{
      const fit=pocket.fits[d.id];
      return d.role==='SAM'&&fit?.task==='hook'&&fit.key?.id===id&&fit.reaction;
    });
    const watch=replace||coverage.reduce((a,b)=>gap(a.at,receiver)<=gap(b.at,receiver)?a:b);
    const cue=replace?pickup+' picks up MIKE. Check '+watch.role+' replacing him inside. ':'Check '+watch.role+'. ';
    const reason='Read '+(steps.length+1)+' · '+cue+player.role+' has a clear lane. Throw on time.';
    steps.push({at,playerId:id,open:true,watchId:watch.id,reason});
    return {steps,decision:{targetId:id,primaryId:order[0],readAt:at,release,arrival,aim,
      hot:false,reason,readSteps:steps}};
  }
  return stop(order.length===5?'All five windows closed.':'No clear lane in the confirmed order.');
}

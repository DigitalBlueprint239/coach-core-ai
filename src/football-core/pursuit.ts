import {fiveStudyNames} from './fiveStudy';
import {FIELD_PROFILES, type PlayDocV4} from './playDocumentV4';
import {isPassRusher} from './passFront';
import {zoneLock} from './filmZone';
import {teachingMotion, type TeachingMotion} from './teachingMotion';
import {positionOnTrack} from './timelineV4';
import {receiverPath} from './passTarget';
import {bearing,between,ease,gap,local,mix,turn} from './throwFlight';
import {groundContact} from './groundContact';
import type {Finish} from './finishTypes';
import type {Yards} from './types';
import type {Rehearsal} from './zoneRehearsal';

type Points=Record<string,Yards>;
type Angles=Record<string,number>;
export type Step={at:Points;def:Points;face:Angles;look:Angles;contacts:TeachingMotion['contacts']};
const interval=1/60;
const plus=(p:Yards,v:Yards,k=1)=>({x:p.x+v.x*k,y:p.y+v.y*k});
const diff=(a:Yards,b:Yards)=>({x:a.x-b.x,y:a.y-b.y});
function cap(v:Yards,limit:number){
  const scale=Math.min(1,limit/Math.max(.00001,Math.hypot(v.x,v.y)));
  return {x:v.x*scale,y:v.y*scale};
}
function unit(v:Yards){
  const norm=Math.max(.0001,Math.hypot(v.x,v.y));
  return {x:v.x/norm,y:v.y/norm};
}
function advance(a:Yards,b:Yards,speed:number){
  return plus(a,cap(diff(b,a),speed*interval));
}
function pursue(now:Yards,prev:Yards,destination:Yards,speed:number,accel=17,carry=false){
  const wanted=cap(diff(destination,now),speed*interval);
  const v=diff(now,prev);
  const next=plus(v,cap(diff(wanted,v),accel*interval*interval));
  return plus(now,carry?next:cap(next,speed*interval));
}
function pointTurn(from:number,to:number,rate:number){
  const error=turn(from,to,1)-from;
  return from+Math.max(-rate*interval,Math.min(rate*interval,error));
}

// Index by team first. Both teams may legally use the same player ID.
function separate(points:Yards[],old:Yards[],fixed:number,partner:number,heading=0,fall=0){
  const axis={x:Math.sin(heading),y:Math.cos(heading)};
  const extension=1.02*fall;
  const locked=(i:number)=>i===fixed||i===partner;
  for(let n=0;n<5;n++){
    let touched=false;
    for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
      const a=points[i],b=points[j];
      let dx=a.x-b.x,dy=a.y-b.y;
      if(Math.abs(dx)>=.89+extension||Math.abs(dy)>=.89+extension||locked(i)&&locked(j))continue;
      // As each player falls, grow the root disk into a capsule along
      // the body. The surrounding players can then brake and step past it.
      if(fall && (locked(i)||locked(j))){
        const along=Math.max(-extension,Math.min(extension,dx*axis.x+dy*axis.y));
        dx-=along*axis.x;
        dy-=along*axis.y;
      }
      const d=Math.hypot(dx,dy);
      const spacing=.875;
      if(d>=spacing)continue;
      touched=true;
      const delta={x:dx/Math.max(.0001,d),y:dy/Math.max(.0001,d)};
      const k=locked(i)?0:locked(j)?1:.5;
      if(k>0)points[i]=advance(old[i],plus(a,delta,(spacing-d)*k),9.55);
      if(k<1)points[j]=advance(old[j],plus(b,delta,-(spacing-d)*(1-k)),9.55);
    }
    if(!touched)break;
  }
}

export function pursuit(play:PlayDocV4,base:Rehearsal,finish:Finish,start:number){
  const players=play.players,defenders=play.defense!.defenders;
  const {targetId:id,qbId,arrival}=finish;
  const run=finish.kind==='run';
  const track=base.routes.find(r=>r.playerId===id);
  const runner=players.findIndex(p=>p.id===id);
  const side=play.formation.strength==='right'?1:-1;
  const toField=FIELD_PROFILES[play.fieldProfileId];
  const center=toField.hashFromCenterYd*(play.ball.hash==='left'?1:play.ball.hash==='right'?-1:0);
  const edge=toField.widthYd/2;
  const clamp=(p:Yards)=>({x:Math.max(center-edge+.16,Math.min(center+edge-.16,p.x)),y:p.y});
  const sideline=(p:Yards)=>edge-Math.abs(p.x-center);
  const initial=base.sample(start),pose=teachingMotion(play,base,start,true);
  const first:Step={at:initial.positions,face:pose.facing,def:pose.defense,look:pose.facingDefense,contacts:pose.contacts};
  const frames=[first];
  const rush=new Set(defenders.filter(p=>isPassRusher(play.defense!,p)).map(p=>p.id));
  const routes=new Map(base.routes.map(r=>[r.playerId,r]));
  const receiver=track?receiverPath(play,track,base.jobs[id]?.title??'',start):()=>first.at[id];
  const window=receiver(arrival);
  const faceCatch=bearing(window,first.at[qbId]);
  const attackSide=Math.sign(window.x-center)||side;
  const pursuitLine=local(window,faceCatch,0,.56);
  const busy=new Map(defenders.map(d=>[d.id,first.contacts.filter(c=>c.defenseId===d.id)]));
  const matches=new Map(base.perimeter?.blockTargets);
  const support=defenders.filter(p=>!rush.has(p.id));
  const handoff=run?start:arrival;
  const targetT=run?0:Math.round((arrival-start)/interval);
  // The interval to the catch is evenly divided so control, the ball
  // and both hands meet at the same instant at any playback rate.
  const tick=run?interval:(arrival-start)/targetT;
  const time=(n:number)=>n<=targetT?start+n*tick:handoff+(n-targetT)*interval;
  let collision=-1,dead=Infinity,impact:ReturnType<typeof groundContact>|undefined,runAngle=0;
  const prefix=base.sample(start-interval);
  const prevDefense=teachingMotion(play,base,start-interval,true).defense;
  const startMotion={at:prefix.positions,def:prevDefense};
  const approach=track?diff(window,receiver(arrival-.07)):{x:0,y:.4};
  const initialDirection=unit(approach);
  const paceAtCatch=Math.min(7,Math.hypot(approach.x,approach.y)/.07);
  const recovery=paceAtCatch<.5?{x:-attackSide*.45,y:-.65}:initialDirection;
  let runnerVelocity=initialDirection;
  // Inside Zone reads the daylight between adjacent linemen at the press.
  // Follow the widest nearby seam, then get vertical off the second step.
  const line=players.filter(p=>/^(LT|LG|C|RG|RT)$/.test(p.role)).map(p=>first.at[p.id]).sort((a,b)=>a.x-b.x);
  const lanes=line.slice(1).map((p,i)=>({x:(line[i].x+p.x)/2,width:p.x-line[i].x}));
  // Judge leverage at the press only. A fired linebacker who met a blocker
  // is accounted for. A free one (e.g. MIKE against the 5–3) threatens any
  // lane that would require the back to cross his face, even on a twist.
  const will=run && zoneLock(play) ? defenders.find(d=>d.role==='WILL') : undefined;
  const freeFire=run&&play.defense?.packageId ? defenders.find(d=>
    play.defense?.pressureIds?.includes(d.id)&&!busy.get(d.id)?.some(c=>c.weight>.35)) : undefined;
  const penalty=(x:number)=>{
    if(will)return Math.max(0,2.8-Math.abs(first.def[will.id].x-x));
    if(!freeFire)return 0;
    const back=first.at[id].x,fit=first.def[freeFire.id].x;
    const closest=Math.min(Math.max(back,x),Math.max(Math.min(back,x),fit));
    return Math.max(0,2.8-Math.abs(fit-closest));
  };
  const cut=lanes.sort((a,b)=>b.width-a.width-.21*(Math.abs(b.x-first.at[id].x)-Math.abs(a.x-first.at[id].x))+
    penalty(a.x)-penalty(b.x))[0].x;
  let tackle=-1;
  let helper:string|undefined, joined:number|undefined;
  function nearest(p:Yards,group:typeof defenders,loc:Points){
    return group.reduce((best,d)=>gap(p,loc[d.id])<gap(p,loc[best.id])?d:best,group[0]);
  }
  const chaseTime=run?start:start+.21;
  // The closest coverage defender drives on the catch. The rest keep
  // outside leverage or depth until a runner declares a direction.
  const firstThreat=nearest(window,support,first.def).id;
  const freeId=base.pass?.freeLaneId;
  const crossHot=!!freeId && first.def[freeId].x*window.x<0;
  const tightCatch = !run && (!freeId||crossHot) && sideline(window)<2.5 && !!fiveStudyNames(play);
  const occupancy=(step:Pick<Step,'at'|'def'>)=>[
    ...players.map(p=>step.at[p.id]),...defenders.map(p=>step.def[p.id]),
  ];

  // Integrate all players together. Pursuit reads the released pass once
  // visible, then uses the runner's current velocity. Seeking does not
  // rerun the play or give defenders an early read of the selected target.
  for(let n=1;n<=targetT+600;n++){
    const t=time(n),elapsed=t-start,held=t-handoff;
    const old=frames[n-1],prev=frames[n-2]??startMotion;
    const at:Points={},def:Points={},face:Angles={},look:Angles={};
    const drive=run?old.at[id]:window;
    const beforeCatch=n<=targetT;
    const slowing=collision<0?1:1-ease(n-collision,0,dead-collision);
    const pair=impact?.at(n-collision,joined);
    if(pair)at[id]=pair.runner;
    else if(beforeCatch)at[id]=receiver(t);
    else if(finish.result==='incomplete')at[id]=plus(old.at[id],recovery,1.9*slowing*interval);
    else if(run&&held<.42){
      const startPoint=first.at[id];
      const x=mix(startPoint.x,cut,ease(held,-.04,.34));
      const y=startPoint.y+held*(held<.21?2.1:2.1+4.35*ease(held,.21,.63));
      at[id]=advance(old.at[id],{x,y},7.15);
    }else{
      const key=nearest(old.at[id],support,old.def);
      const relative=diff(old.def[key.id],old.at[id]);
      const leverage=relative.y>0&&relative.y<6?Math.sign(-relative.x)*.32:0;
      // A settled receiver near the boundary tucks inside as he turns.
      const boundary=sideline(old.at[id])<3?-attackSide*(tightCatch ? .60 : .45):0;
      const yaw=boundary||leverage||-attackSide*.055;
      const gain=run?1:tightCatch?ease(held,0,.22):ease(held,.02,.48);
      const lane={x:Math.sin(yaw),y:Math.cos(yaw)};
      const velocity=between(initialDirection,lane,gain);
      const pace=(run?6.4:mix(Math.max(2.6,paceAtCatch),6.65,gain))*slowing;
      runnerVelocity=between(runnerVelocity,velocity,.18);
      at[id]=plus(old.at[id],runnerVelocity,interval*pace);
    }
    const ball=at[id];
    const vel=cap(diff(ball,old.at[id]),7*interval);
    const runnerSide=Math.sign(ball.x-center)||side;
    if(!beforeCatch)runAngle=turn(runAngle,bearing(old.at[id],ball),gap(old.at[id],ball)>.001?.17:0);

    const attached=run?1-ease(held,.26,1.02):1-ease(elapsed,.12,.52);
    const waiting=t<chaseTime?teachingMotion(play,base,t,true):undefined;
    // Only after possession, allow other route runners to screen a
    // nearby pursuit lane. Keep a single match per player through the
    // rep rather than chasing whichever defender is closest each tick.
    if(!run&&n===targetT+1&&finish.result!=='incomplete'){
      const candidates=players.filter(p=>routes.has(p.id)&&p.id!==id&&p.id!==qbId)
        .flatMap(p=>support.map(d=>({offense:p.id,defense:d.id,range:gap(old.at[p.id],old.def[d.id])})))
        .filter(c=>c.range<6.6&&gap(old.at[c.offense],ball)<13&&gap(old.def[c.defense],ball)>1.7)
        .sort((a,b)=>a.range-b.range);
      const taken=new Set<string>();
      for(const c of candidates){
        if(matches.has(c.offense)||taken.has(c.defense))continue;
        matches.set(c.offense,c.defense);
        taken.add(c.defense);
      }
    }
    for(const p of players){
      const k=p.id,here=old.at[k],original=first.at[k];
      if(k===id)continue;
      const route=routes.get(k);
      if(k===qbId){
        const yaw=bearing(original,drive);
        const step=run?.42*ease(elapsed,0,.57):.39*ease(elapsed,0,.33)+.46*ease(elapsed,.4,1.5)
          +.86*ease(elapsed,1.2,3.35);
        at[k]=local(original,yaw,(run?-side:0)*step,step);
      }else if(route&&held<=.025){
        const mark=positionOnTrack(route,t);
        // A receiver who has settled works back a step toward the ball.
        at[k]=clamp(local(mark,bearing(mark,old.at[qbId]),0,.39*ease(t,Math.max(start,route.endsAt),Math.max(start,route.endsAt)+.75)));
      }else if(route||run&&!/^(LT|LG|C|RG|RT)$/.test(p.role)){
        const match=matches.get(k);
        const defender=match&&match!==finish.tacklerId&&match!==helper?old.def[match]:undefined;
        const leverage=defender&&gap(here,defender)<(run?10:7)&&gap(defender,ball)>1.65;
        const lane={x:ball.x+Math.sign(here.x-ball.x)*3.4,y:ball.y+1.1};
        const aim=leverage?local(defender,bearing(defender,ball),0,1.02):collision<0||finish.result==='incomplete'?lane:here;
        at[k]=clamp(pursue(here,prev.at[k],aim,(leverage?4.35:5.85)*slowing,20));
      }else{
        const push=local(original,first.face[k]??0,0,(run?.46:-.14)*ease(elapsed,0,.56));
        const lane={x:ball.x+(original.x-first.at[id].x)*.39,y:ball.y-3.1};
        const effort=run?ease(elapsed,.36,1.06):ease(elapsed,.24,1);
        const trail=advance(here,lane,(p.role==='RB'?5.45:4.3)*slowing);
        at[k]=advance(here,between(push,trail,effort),5.55);
      }
    }
    for(const [j,p] of defenders.entries()){
      const k=p.id,here=old.def[k],oldest=prev.def[k];
      const engaged=busy.get(k)!,front=rush.has(k);
      const releaseLag=front?.19:((p.role.startsWith('CB')?.05:0)+(p.deep?.1:0));
      // Rushers work free of the block before chasing from the inside.
      if(tackle===j&&pair){
        def[k]=pair.defender;
        continue;
      }
      // Only one upright helper can fill the free flank. Steer using
      // current velocity and brake to the outside as the runner descends.
      if(impact&&pair&&k===helper){
        const {heading,side}=impact.ground;
        const phase=(n-collision)/impact.frames;
        const clear=ease(phase,.32,.77);
        const flank=local(ball,heading,-side*(.94+.89*clear),0);
        const lead=plus(flank,vel,4*(1-clear));
        const pace=Math.min(7.5,1.15+gap(here,lead)*6)*slowing;
        def[k]=clamp(pursue(here,oldest,lead,pace,23));
        continue;
      }
      if(waiting&&!front){
        def[k]=waiting.defense[k];
        continue;
      }
      const original=first.def[k];
      const elapsedRead=t-chaseTime-releaseLag;
      if(engaged.length&&attached>.72){
        // Share pressure across an actual double team. A blocker who
        // peels off cannot pull the defender along on his climb.
        const drive={x:0,y:0};
        let load=0;
        for(const c of engaged){
          const blocker=c.offenseId;
          const weight=c.weight*(1-ease(gap(old.at[blocker],here),1.05,1.33));
          const step=diff(at[blocker],old.at[blocker]);
          drive.x+=weight*step.x;
          drive.y+=weight*step.y;
          load+=weight;
        }
        if(load>.05){
          def[k]=plus(here,cap(drive,4.3*interval*Math.max(1,load)),1/Math.max(1,load));
          continue;
        }
      }
      const force=p.role.startsWith('CB');
      const otherSide=Math.sign(original.x-center)!==attackSide;
      const supportWidth=run||front||k===firstThreat?0:1-ease(held,.08,.92);
      const leverage=otherSide?-1.9:force?2.35:p.deep?.75:-1.26;
      const lane=runnerSide*mix(force?.25:front?-.18:0,leverage,supportWidth);
      const depth=p.deep?2.8:force?1.1:otherSide?.45:.2;
      const lead=Math.min(.46,gap(here,ball)*.047);
      const point=beforeCatch?window:plus(ball,vel,lead/interval);
      // A receiver breaking for the short sideline can leave no space for
      // outside leverage. Close on the upfield hip with the boundary as help.
      const boundaryCorner=(base.pass?.freeLaneId||tightCatch)&&force&&!otherSide&&sideline(point)<2.5;
      let pivot=boundaryCorner?local(point,0,-runnerSide*.35,1.2):local(point,0,lane,depth*supportWidth);
      if(impact&&pair){
        const center=between(pair.runner,pair.defender,.5);
        const radius=gap(here,center);
        const brake=1-ease(radius,2,4.2);
        const near=local(center,bearing(center,here),0,2.08);
        pivot=between(pivot,near,brake);
      }
      const reaction=ease(elapsedRead,-.085,front?.42:.26);
      const check=pair?mix(.26,1,ease(gap(here,ball),1.5,4.6)):1;
      const speed=(front?5.35:p.deep?7.65:7.18)*reaction*slowing*check;
      // A hot throw across the formation leaves a wall of occupied lanes.
      // Clear the guards behind their sets before taking the pursuit angle.
      const cross=crossHot&&freeId===k&&elapsedRead>=0;
      const destination=cross&&here.x*runnerSide<6.1?{x:runnerSide*7,y:-4.0}:
        front&&elapsedRead<.62?between(local(original,0,runnerSide*2.1,1.25),pivot,ease(elapsedRead,.24,.62)):pivot;
      // A free linebacker still has forward momentum when the ball leaves.
      // Decelerate through the release lag, then turn into pursuit.
      const brake=base.pass?.freeLaneId===k&&elapsedRead<.2;
      // The flat defender under control can force the runner upfield.
      // Brake to fit the near hip before driving a settled target outside.
      const close=crossHot&&tightCatch&&!front&&!force&&collision<0;
      const pace=close?Math.min(speed,Math.sqrt(9+36*Math.max(0,gap(here,beforeCatch?window:ball)-1.05))):speed;
      // A five-out zone helper may still be expanding at release. Brake
      // through the read instead of resetting that momentum on the first
      // pursuit frame. Contacts and the catch contest remain world-space.
      const zoneCarry=base.pass?.fits[k]?.reaction&&elapsedRead<.2;
      // A defender closing from over the top brakes for the catcher's
      // near hip. An underneath defender can still break on the pass.
      // Never add speed, and judge the contest only at actual arrival.
      const capCatch=beforeCatch&&base.pass?.fits[k]?.reaction&&original.y>window.y;
      const controlled=capCatch?Math.min(pace,Math.sqrt(2.25+28*Math.max(0,gap(here,window)-1.08))):pace;
      def[k]=clamp(pursue(here,oldest,destination,controlled,front?14:18,!!zoneCarry||brake||close));
    }

    const actors=occupancy({at,def});
    const settle=impact?ease(n-collision,0,.70*impact.frames):0;
    separate(actors,occupancy(old),runner,tackle<0?-1:players.length+tackle,impact?.ground.heading,settle);
    players.forEach((p,i)=>at[p.id]=actors[i]);
    defenders.forEach((p,j)=>def[p.id]=actors[j+players.length]);

    if(n===targetT){
      const contest=nearest(pursuitLine,support,def);
      const reaches=gap(def[contest.id],pursuitLine)<.59&&gap(def[contest.id],ball)<1.12;
      if(reaches||sideline(ball)<=.18){
        finish.result='incomplete';
        // A late breakup cannot retroactively set the quarterback’s read.
        if(!play.read.length)finish.keyId??=contest.id;
        collision=n;dead=n+33;
      }
    }
    if(!beforeCatch&&collision<0){
      // Shed any meaningful engagement before making a free pursuit fit.
      const free=defenders.filter(d=>!old.contacts.some(c=>c.defenseId===d.id&&c.weight>.35));
      if(sideline(ball)<=.12||ball.y>=50){
        finish.result=ball.y>=50?'touchdown':'out';
        collision=n;dead=n;
      }else if(free.length){
        // A square fit in front can close immediately. A chasing defender
        // must first catch the near hip and match the runner's stride.
        const closest=nearest(ball,free,def);
        const offset=diff(def[closest.id],ball);
        const path=unit(vel);
        const behind=Math.max(0,-path.x*offset.x-path.y*offset.y);
        const matchTime=(run?.12:.19)+Math.min(1,behind)*.24;
        if(gap(ball,def[closest.id])<1.02&&held>=matchTime){
          tackle=defenders.indexOf(closest);
          finish.tacklerId=closest.id;
          finish.result='tackle';
          collision=n;
          const span=Math.min(6,n);
          const earlier=frames[n-span];
          impact=groundContact({runner:ball,defender:def[closest.id],beforeRunner:earlier.at[id],
            beforeDefender:earlier.def[closest.id],dt:t-time(n-span),time:t,side,
            runnerRole:players[runner].role,defenderRole:closest.role});
          dead=n+impact.frames;
          finish.ground=impact.ground;
          finish.contact=t;
          finish.whistle=time(dead);
          // Read the actual fit, never a future finish. A defender already
          // engaged, arriving from behind or screened by the first defender
          // stays in normal pursuit and brakes outside the falling pair.
          const ground=impact.ground;
          const available=support.filter(({id:k})=>{
            if(k===closest.id||gap(def[k],ball)>2.45||gap(def[k],def[closest.id])<1.25)return false;
            if(old.contacts.some(c=>c.defenseId===k&&c.weight>.05))return false;
            const angle=bearing(ball,def[k])-ground.heading;
            const across=-ground.side*Math.sin(angle)*gap(ball,def[k]);
            const along=Math.cos(angle)*gap(ball,def[k]);
            return across>.55&&along>-.55&&Math.cos(bearing(def[k],ball)-old.look[k])>.82;
          });
          if(available.length)helper=nearest(ball,available,def).id;
        }
      }
    }
    if(helper&&impact&&joined===undefined){
      const age=n-collision;
      const {heading,side}=impact.ground;
      const flank=local(ball,heading,-side*.94,0);
      if(age>.34*impact.frames)helper=undefined;
      else if(age>=3&&gap(def[helper],flank)<.42&&gap(def[helper],ball)<=1.08&&
        gap(def[helper],def[finish.tacklerId!])>1.22){
        joined=age;
        finish.assist={defenderId:helper,arrived:t,released:time(collision+Math.round(.54*impact.frames))};
      }
    }
    const live=impact?1-ease(n-collision,.15*impact.frames,.68*impact.frames):1;
    const contacts=first.contacts.map(c=>({...c,weight:c.weight*attached*live*
      (1-ease(gap(at[c.offenseId],def[c.defenseId]),1.05,1.33))})).filter(c=>c.weight>.01);
    if(held>.04&&finish.result!=='incomplete'&&live){
      for(const [offenseId,defenseId] of matches){
        if(defenseId===finish.tacklerId||defenseId===helper||gap(ball,at[offenseId])<1.42)continue;
        const d=gap(def[defenseId],at[offenseId]);
        const squared=Math.cos(old.face[offenseId]-bearing(at[offenseId],def[defenseId]));
        const visible=Math.cos(old.look[defenseId]-bearing(def[defenseId],at[offenseId]));
        const weight=(1-ease(d,.97,1.26))*ease(held,.04,.32)*live*
          ease(squared,.04,.6)*ease(visible,-.1,.4);
        if(weight>.01)contacts.push({offenseId,defenseId,weight});
      }
    }
    for(const p of players){
      const k=p.id,here=at[k],from=old.at[k];
      const movement=gap(from,here)>.005?bearing(from,here):bearing(here,ball);
      const contact=contacts.find(c=>c.offenseId===k);
      let aim=contact?bearing(here,def[contact.defenseId]):movement;
      if(k===qbId)aim=bearing(here,beforeCatch?window:ball);
      if(k===id){
        if(run)aim=held<.32?bearing(here,{x:cut,y:.65}):runAngle;
        else if(held<=0)aim=turn(old.face[k],faceCatch,ease(held,-.48,-.08));
        else aim=turn(faceCatch,runAngle,ease(held,.055,.51));
      }
      if(k===id&&pair&&impact){
        const amount=ease(n-collision,0,.53*impact.frames);
        aim=turn(frames[collision].face[k],impact.ground.heading,amount);
      }
      face[k]=pointTurn(old.face[k],aim,k===id?8.5:5.9);
    }
    for(const p of defenders){
      const k=p.id,here=def[k];
      const contact=contacts.find(c=>c.defenseId===k);
      const aim=contact?bearing(here,at[contact.offenseId]):
        waiting?waiting.facingDefense[k]:bearing(here,beforeCatch?window:ball);
      if(pair&&impact&&k===finish.tacklerId){
        const amount=ease(n-collision,0,.53*impact.frames);
        look[k]=pointTurn(old.look[k],turn(frames[collision].look[k],impact.ground.heading,amount),9);
      }else look[k]=pointTurn(old.look[k],aim,6.5);
    }
    frames.push({at,face,def,look,contacts});
    if(n>=dead)break;
  }
  const last=frames.length-1;
  finish.whistle=time(last);
  finish.contact=time(collision<0?last:collision);
  finish.spot={...frames[last].at[id]};
  const atTime=(t:number):Step=>{
    const tickIndex=t<=handoff?(t-start)/tick:targetT+(t-handoff)/interval;
    const count=Math.max(0,Math.min(last,tickIndex));
    const i=Math.floor(count),k=count-i;
    if(i===last||k===0)return frames[i];
    const a=frames[i],b=frames[i+1],at:Points={},def:Points={},face:Angles={},look:Angles={};
    for(const p of players){
      const id=p.id;at[id]=between(a.at[id],b.at[id],k);face[id]=turn(a.face[id],b.face[id],k);
    }
    for(const p of defenders){
      const id=p.id;def[id]=between(a.def[id],b.def[id],k);look[id]=turn(a.look[id],b.look[id],k);
    }
    return {at,face,def,look,contacts:k<.5?a.contacts:b.contacts};
  };
  return {atTime,faceCatch,window};
}

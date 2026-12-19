// Full-speed, rewindable rehearsal. Keep the library's route-only and
// exchange-only models intact for editing, evidence and assignment checks.
import type {PlayDocV4} from './playDocumentV4';
import {resolveRehearsal,type Rehearsal} from './zoneRehearsal';
import {teachingMotion,type TeachingMotion} from './teachingMotion';
import {passDecision} from './passDecision';
import {ZONE_CLOCK} from './runGame';
import {zoneCutCue} from './filmZone';
import {pursuit} from './pursuit';
import {groundPocket} from './groundPocket';
import {bearing,between,ease,local,makeThrow,mix,turn} from './throwFlight';
import type {Finish,ReadStep} from './finishTypes';

function scanFacing(steps:ReadStep[],t:number,qb:string,spots:ReturnType<Rehearsal['sample']>['positions'],base:number){
  let yaw=base;
  for(let i=0;i<steps.length;i++){
    const start=i?steps[i-1].at:.32;
    if(t<=start)break;
    const at=steps[i], target=bearing(spots[qb],spots[at.playerId]);
    yaw=turn(yaw,target,.70*ease(t,start,at.at));
  }
  return yaw;
}

function checks(play:PlayDocV4,steps:ReadStep[]=[]){
  return steps.slice(0,-1).map(step=>{
    const name=play.players.find(p=>p.id===step.playerId)!.role;
    return {t:step.at,label:'Check '+name,detail:name+' · '+step.reason+' Move to the next read.'};
  });
}

export function resolveLivePlay(play:PlayDocV4):Rehearsal {
  const base=resolveRehearsal(play);
  const qb=play.players.find(p=>p.role==='QB');
  const back=play.players.find(p=>p.role==='RB');
  const run=!!base.perimeter;
  if(!qb||!play.defense||(!base.pass&&!run)||Object.keys(base.jobs).length!==11)return base;
  let hold:string|undefined;
  let staffNoThrow=false;
  let reads:ReadStep[]|undefined;
  const pick=base.pass?passDecision(play,base,(reason,intentional,steps)=>{
    hold=reason;staffNoThrow=intentional===true;reads=steps;
  }):undefined;
  if(hold&&base.pass&&staffNoThrow&&reads?.length){
    const steps=reads,last=steps[steps.length-1],at=last.at;
    const duration=at+.52;
    const events=base.events.filter(e=>e.t<duration&&e.label!=='Read'&&e.label!=='Finish')
      .map(e=>e.label==='Catch'?{...e,label:'Receive snap'}:e);
    const role=play.players.find(p=>p.id===last.playerId)!.role;
    events.push(...checks(play,steps),{t:at,label:'Read',detail:role+' · '+last.reason+' '+hold},
      {t:duration,label:'Whistle',detail:'No throw. QB keeps possession.'});
    const frame=(cursor:number)=>{
      const t=Number.isFinite(cursor)?Math.max(0,Math.min(duration,cursor)):0;
      const raw=base.sample(t),motion=teachingMotion(play,base,t,true);
      const yaw=scanFacing(steps,t,qb.id,raw.positions,motion.facing[qb.id]);
      const facing={...motion.facing,[qb.id]:yaw};
      const football=motion.football&&t>=.25?{...motion.football,...local(raw.positions[qb.id],yaw,.07,.4),yaw}:motion.football!;
      return {pose:{...raw,headings:facing,ball:{x:football.x,y:football.y}},motion:{...motion,facing,football}};
    };
    return {...base,duration,events:events.sort((a,b)=>a.t-b.t),pass:{...base.pass,decision:at,heldReason:hold,staffNoThrow,readSteps:steps},
      sample:t=>frame(t).pose,liveMotion:t=>frame(t).motion,
      jobs:{...base.jobs,[qb.id]:{title:'Protect the ball',detail:base.jobs[qb.id].detail+' '+hold}}};
  }
  if(hold&&base.pass){
    // End a no-throw rehearsal at the staff whistle with possession intact.
    // Never emit a target, a catch or a simulated legal throwaway from the pocket.
    const readAt=base.pass.decision;
    const duration=Math.max(base.duration,readAt+.58);
    const events=base.events.filter(e=>e.label!=='Read'&&e.label!=='Finish')
      .map(e=>e.label==='Catch'?{...e,label:'Receive snap'}:e);
    events.push({t:readAt,label:'Read',detail:hold},{t:duration,label:'Whistle',detail:'No throw. Review the covered window.'});
    return {...base,duration,events:events.sort((a,b)=>a.t-b.t),pass:{...base.pass,heldReason:hold,staffNoThrow},
      jobs:{...base.jobs,[qb.id]:{title:'Protect the ball',detail:'Set your feet and read the coverage.'}}};
  }
  if(!pick&&(!run||!back))return base;
  const targetId=pick?.targetId??back!.id;
  const readAt=pick?.readAt??ZONE_CLOCK.handoff;
  const release=pick?.release??ZONE_CLOCK.handoff;
  const arrival=pick?.arrival??ZONE_CLOCK.handoff;
  const start=run?ZONE_CLOCK.landmark:release;
  const side=pick?Math.sign(pick.aim.x)||1:1;
  const finish:Finish={
    kind:run?'run':'pass',qbId:qb.id,targetId,primaryId:pick?.primaryId??targetId,
    ...(pick?.readSteps?{readSteps:pick.readSteps}:{}),
    keyId:pick?.keyId,readAt,release,arrival,side,contact:0,whistle:0,result:'tackle',spot:{x:0,y:0},
    reason:pick?.reason??zoneCutCue(play),
  };
  const continuation=pursuit(play,base,finish,start);
  const {whistle,result}=finish;
  if(result==='tackle'&&!finish.tacklerId)return base;
  const atSnap=base.sample(start).positions;
  const from=atSnap[qb.id];
  const yaw=bearing(from,continuation.window);
  const throwBall=run?undefined:makeThrow(finish,from,yaw,continuation.window,continuation.faceCatch);
  const prior=teachingMotion(play,base,start,true);
  if(!prior.football)return base;
  const ball=prior.football;
  if(run)finish.side=ball.exchangeSide;
  const role=(id:string)=>play.players.find(p=>p.id===id)?.role??id;
  const target=role(targetId);
  const name=play.defense.defenders.find(d=>d.id===finish.tacklerId)?.role;
  const end=result==='incomplete'?'Incomplete pass.':result==='out'?target+' steps out of bounds.':
    result==='touchdown'?target+' reaches the end zone.':target+' down. '+name+' stops forward progress.';
  const events=base.events.filter(e=>e.t<start-.001&&e.label!=='Read'&&e.label!=='Finish')
    .map(e=>e.label==='Catch'?{...e,label:'Receive snap'}:{...e});
  if(run)events.push({t:start,label:'Cut',detail:finish.reason});
  else {
    events.push(...checks(play,pick?.readSteps),{t:readAt,label:'Read',detail:finish.reason},
      {t:release,label:'Throw',detail:'QB releases to '+target+'.'},
      {t:arrival,label:result==='incomplete'?'Breakup':'Catch',detail:result==='incomplete'?'The ball comes loose before control.':target+' secures the pass and turns upfield.'});
  }
  if(result==='tackle')events.push({t:finish.contact,label:'Contact',detail:name+' closes on '+target+'.'});
  if(finish.ground)events.push({t:finish.ground.down,label:'Down',detail:target+' reaches the turf with control.'});
  events.push({t:whistle,label:'Whistle',detail:end});
  events.sort((a,b)=>a.t-b.t);
  // Merge simultaneous route and decision landmarks so keys and stepping
  // remain unique even after a coach changes a route.
  const checkpoints:Rehearsal['events']=[];
  for(const event of events){
    const previous=checkpoints.at(-1);
    if(previous&&Math.abs(previous.t-event.t)<1e-6){
      previous.label=event.label;previous.detail+=' '+event.detail;
    }else checkpoints.push({...event});
  }
  type Snapshot={frame:ReturnType<Rehearsal['sample']>;motion:TeachingMotion};
  let cache:{t:number;state:Snapshot}|undefined;
  function sample(cursor:number):Snapshot {
    const t=Number.isFinite(cursor)?Math.max(base.preSnap?.start ?? -1,Math.min(whistle,cursor)):0;
    if(cache?.t===t)return cache.state;
    const before=t<start;
    const step=before?undefined:continuation.atTime(t);
    const original=before?base.sample(t):undefined;
    const prefix=before?teachingMotion(play,base,t,true):prior;
    const now=step?.at??original!.positions;
    const facing={...(step?.face??prefix.facing)};
    const defense=step?.def??prefix.defense;
    const facingDefense=step?.look??prefix.facingDefense;
    const contacts=step?.contacts??prefix.contacts;
    let football=prefix.football!;
    let carrier=original?.carrier;
    if(throwBall){
      const point=now[finish.primaryId];
      const primary=bearing(now[qb!.id],point);
      const scan=finish.readSteps?scanFacing(finish.readSteps,t,qb!.id,now,facing[qb!.id]):
        turn(facing[qb!.id],primary,.74*ease(t,.28,Math.max(.4,readAt-.16)));
      const committed=turn(scan,yaw,ease(t,finish.readSteps?readAt:readAt-.16,release-.04));
      facing[qb!.id]=turn(committed,bearing(now[qb!.id],now[targetId]),ease(t,release+.09,arrival+.36));
      football=throwBall(t,now[qb!.id],facing[qb!.id],now[targetId],facing[targetId],football);
      if(t>=release)carrier=t>=arrival&&result!=='incomplete'?targetId:undefined;
    }else if(!before){
      const angle=facing[targetId];
      const dir=angle+ball.exchangeSide*.848;
      football={...ball,...local(now[targetId],dir,0,.39),yaw:angle-ball.exchangeSide*.255,
        height:1.165-.11*ease(t,finish.contact,whistle)};
      carrier=targetId;
    }
    if(finish.ground&&t>=finish.contact){
      const {right,front,height,pitch,yaw,blend}=groundPocket(finish,t);
      const heading=facing[targetId];
      const grip=local(now[targetId],heading,right,front);
      football={...football,...between(football,grip,blend),height:mix(football.height,height,blend),
        yaw:turn(football.yaw,heading+yaw,blend),pitch:mix(football.pitch,pitch,blend)};
    }
    const frame={positions:now,headings:facing,ball:{x:football.x,y:football.y},carrier};
    const motion={...prefix,football,finish,defense,facingDefense,facing,contacts};
    const state={frame,motion};
    cache={t,state};
    return state;
  }
  return {...base,finish,duration:whistle,events:checkpoints,
    ...(pick?.readSteps&&base.pass?{pass:{...base.pass,decision:readAt,readSteps:pick.readSteps}}:{}),
    sample:t=>sample(t).frame,liveMotion:t=>sample(t).motion};
}

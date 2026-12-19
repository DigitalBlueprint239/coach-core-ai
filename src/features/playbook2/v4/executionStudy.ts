import type {PlayDocV4} from '../../../football-core';
import {teachingLibrary} from '../../../football-core/library';
import {installCheck,isPaused,resolveStaffPlay} from '../../../football-core/installCheck';
import {jurisdictionForPlay} from '../../../football-core/jurisdiction';
import type {StaffRulebook} from '../../../football-core/staffRulebook';
import {isLiveFront,liveFronts,supportsFrontCoverage} from '../../../football-core/defense';
import {allCalls,callParts,defensiveCalls,setDefensiveCall,supportsCall} from '../../../football-core/defensiveCalls';
import {setDefense,setDefensiveFront} from '../../../football-core/playEditsV4';
import {resolveLivePlay} from '../../../football-core/livePlay';
import {staffDrawing} from '../../../football-core/staffDrawing';
import {isCustomRun} from '../../../football-core/customRunIdentity';
import {inspectPlayV4,confirmProgression} from '../../../football-core/checksV4';
import {gapKind} from '../../../football-core/gapIdentity';
import {resolveRehearsal,type Rehearsal} from '../../../football-core/zoneRehearsal';
import type {TeachingMotion} from '../../../football-core/teachingMotion';
import type {View} from './scene/space';

// Slant Flat reads now name the underneath pair. Preserve earlier pinned answers as historical.
export const ENGINE='rehearsal-4.3';
export type Pause={
  selected:string; defenderId?:string; time:number; camera:View; three:boolean; teaching:boolean;
  clean:boolean; hidden:boolean; tactical:boolean; wide:boolean;
};
const visibleCoverages=teachingLibrary().coverages;
export const coverName=(play:PlayDocV4)=>visibleCoverages.find(c=>c.id===play.defense?.coverageId)?.name??'Unspecified look';

// Gap calls share the same exchange, blocking and pursuit sampler in both modes.
// Teach ends at the insert. Do not draw or pin a tackle beyond this checkpoint.
export function teachingModel(play:PlayDocV4,live?:Rehearsal):Rehearsal{
  if(!gapKind(play)&&!isCustomRun(play)&&play.concept?.id!=='counter-gt@1')return resolveRehearsal(play);
  const model=live??resolveRehearsal(play);
  const motion=model.liveMotion;
  const duration=model.events.find(e=>e.label==='Wrap'||e.label==='Wrap fit'||e.label==='Press')?.t;
  if(model.finish?.kind!=='run'||!motion||!duration)return model;
  const sample=(time:number)=>model.sample(Math.min(time,duration));
  const frames=Array.from({length:25},(_,i)=>sample(duration*i/24).positions);
  return {...model,duration,sample,finish:undefined,
    paths:Object.fromEntries(play.players.map(p=>[p.id,frames.map(frame=>frame[p.id])])),
    events:model.events.filter(e=>e.t<=duration),
    liveMotion:t=>({...motion(Math.min(t,duration)),finish:undefined})};
}

export function isCalledRun(model:Rehearsal) {
  return model.zone||model.finish?.kind==='run'||!!(model.liveMotion&&model.events.some(e=>e.label==='Handoff'||e.label==='Called handoff'));
}

// A variant is disposable. Do not drop an intentional pressure, late rotation,
// manual alignment or coach read in order to get a runnable alternative.
export function scenarios(base:PlayDocV4,staff?:StaffRulebook,includeFronts=false) {
  const ctx={jurisdiction:jurisdictionForPlay(base),staff};
  if(isPaused(installCheck(base,ctx),'3d'))return [];
  const d=base.defense;
  if(!d||!isLiveFront(d.frontId)||(!d.packageId&&(d.rotation||d.pressureIds?.length))||base.hot||!d.coverageId)return [];
  const fixedFront=staffDrawing(base)||gapKind(base)||base.concept?.id==='counter-gt@1'||base.concept?.id==='dragon-over';
  const standard=setDefense(base,d.coverageId).defense!;
  if(!d.defenders.every(a=>standard.defenders.some(b=>b.id===a.id&&a.role===b.role&&
    Math.hypot(a.at.x-b.at.x,a.at.y-b.at.y)<1e-6)))return [];
  // Do not strip a named call while testing another coverage. A comparison
  // only changes what the label names and never writes back a staff choice.
  const looks:{id:string;changed:PlayDocV4}[]=d.packageId?[]:visibleCoverages.filter(c=>c.id!==d.coverageId&&(!fixedFront||c.id==='cover-2'||c.id==='cover-3')&&supportsFrontCoverage(d.frontId,c.id))
    .map(c=>({id:String(c.id),changed:setDefense(base,c.id)}));
  // Change one dimension at a time. Never replace a staff call to manufacture a comparison.
  if(includeFronts&&!fixedFront&&!base.installPolicy&&!base.releases?.length&&!base.staffOverrides&&
    !base.read.some(step=>step.focus.startsWith('Target '))){
    if(d.packageId)looks.push({id:'call/base',changed:setDefensiveCall(base,'base')});
    for(const front of liveFronts){
      if(front.id===d.frontId||!supportsFrontCoverage(front.id,d.coverageId))continue;
      const updated=setDefensiveFront(base,front.id);
      if(d.packageId&&!supportsCall(updated,d.packageId))continue;
      const changed=d.packageId?setDefensiveCall(updated,d.packageId):updated;
      if(changed.defense?.coverageId===d.coverageId&&changed.defense?.packageId===d.packageId)
        looks.push({id:'front/'+front.id,changed});
    }
    // With a combined call, let the coach isolate one change, for example
    // removing the blitz while keeping the twist and late rotation intact.
    if(d.packageId?.includes('+')||d.packageId==='double-fire'){
      const current=callParts(d.packageId);
      for(const id of allCalls){
        if((!id.includes('+')&&id!=='double-fire')||!supportsCall(base,id))continue;
        const other=callParts(id);
        const diff=Number(other.pressure!==current.pressure)+Number(other.game!==current.game)+Number(other.opposite!==current.opposite)+Number(other.disguise!==current.disguise);
        if(diff===1)looks.push({id:'call/'+id,changed:setDefensiveCall(base,id)});
      }
    }
    for(const call of defensiveCalls){
      if(!supportsCall(base,call.id)||call.id===d.packageId)continue;
      const changed=setDefensiveCall(base,call.id);
      if(changed.defense?.coverageId===d.coverageId)looks.push({id:'call/'+call.id,changed});
    }
  }
  const order=base.concept?.id==='custom-pass@1'?inspectPlayV4(base).qb:undefined;
  return looks.flatMap(({id,changed})=>{
    // Only the disposable compare preview replays the coach's order against
    // the other shell. A real coverage edit still clears confirmation.
    if(order?.kind==='coach'){
      if(base.reaction||changed.defense?.frontId!==d.frontId)return [];
      changed=confirmProgression(changed,order.orderedIds);
    }
    if(isPaused(installCheck(changed,ctx),'3d'))return [];
    const play=resolveStaffPlay(changed,staff);
    const model=resolveLivePlay(play);
    return model.finish||(order?.kind==='coach'&&model.pass?.staffNoThrow)?[{id,play,model}]:[];
  });
}

// Read the one existing carrier field. No independent simulation clock or
// ownership transitions in the UI. "Dead" may retain the last secured holder.
export function possession(model:Rehearsal,t:number) {
  const {carrier:holder,ball}=model.sample(t), f=model.finish;
  if(!ball)return {phase:'No ball modeled'} as const;
  if(t<0)return {phase:'Set',holder} as const;
  if(f){
    if(t>=f.whistle)return {phase:'Dead',holder} as const;
    if(f.kind==='pass'&&t>=f.release){
      if(t<f.arrival)return {phase:'In flight'} as const;
      if(f.result==='incomplete')return {phase:'Incomplete'} as const;
      if(t<f.arrival+.12)return {phase:'Catch',holder} as const;
    }
    if(f.ground&&t>=f.ground.down)return {phase:'Down',holder} as const;
    if(t>=f.arrival)return {phase:f.kind==='run'&&t<f.arrival+.12?'Handoff':'Secured',holder} as const;
  }
  if(!holder)return {phase:'Snap'} as const;
  const mesh=model.events.find(e=>e.label==='Mesh');
  const give=model.events.find(e=>e.label==='Handoff');
  if(give&&t>=give.t&&t<give.t+.12)return {phase:'Handoff',holder} as const;
  return {phase:give&&t>=give.t?'Secured':mesh&&t>=mesh.t?'Exchange':'Possession',holder} as const;
}

export function rolePhase(model:Rehearsal,motion:TeachingMotion,t:number,id:string,defending:boolean){
  const f=model.finish;
  if(t<0){
    const response=model.preSnap?.reaction;
    const active=defending&&response?.status==='ready'&&response.ids.includes(id);
    const key=active?response.moverId:id;
    const move=model.preSnap?.moves.find(m=>m.playerId===key);
    if(!move||t<move.timing.startsAt)return 'Check alignment';
    if(t>=move.timing.endsAt)return 'Set · Hold alignment';
    return active?response.message:'Before the snap · '+move.kind;
  }
  if(f&&t>=f.whistle)return 'Whistle · disengage';
  if(!f&&t>=model.duration)return 'End of assignment example';
  if(defending){
    if(f&&t>=f.contact&&f.result==='tackle'){
      if(id===f.tacklerId)return t>=(f.ground?.down??Infinity)?'Settle':'First contact';
      if(f.assist?.defenderId===id&&t>=f.assist.arrived)return t<f.assist.released?'Support contact':'Release';
      return 'Close under control';
    }
    if(motion.contacts.some(c=>c.defenseId===id&&c.weight>.1))return 'Engaged with a blocker';
    if(f&&t>=f.arrival)return f.result==='incomplete'?'Slow after breakup':'Pursuit or contain';
    if(f?.kind==='pass'&&t>=f.release)return 'React to the throw';
    return motion.enabled||motion.pass?'Read step or assigned track':'Hold alignment';
  }
  if(isCalledRun(model)&&!model.zone){
    const give=model.events.find(e=>e.label==='Handoff');
    const mesh=model.events.find(e=>e.label==='Mesh');
    const job=model.jobs[id];
    if(give&&job?.target==='RB')return t>=give.t?'Carry out the fake':mesh&&t>=mesh.t?'Present the ball':'Receive and open';
    if(give&&t<give.t&&mesh&&t>=mesh.t&&model.sample(give.t).carrier===id)return 'Form the pocket';
  }
  if(motion.contacts.some(c=>c.offenseId===id&&c.weight>.1))return 'Engaged with defender';
  if(f&&t>=f.arrival&&f.targetId===id){
    if(f.result==='incomplete')return 'No control';
    if(f.ground&&t>=f.contact)return t>=f.ground.down?'Down':'Contact';
    return 'Secure and advance';
  }
  if(f?.qbId===id&&f.kind==='pass')return t>=f.release?'Follow through':t>=f.readAt?'Prepare throw':
    t>=(model.pass?.plant??Infinity)?'Plant and read':'Receive and set';
  if(f?.kind==='pass'&&t>=f.release&&f.targetId===id)return 'Track the ball';
  const route=model.routes.find(r=>r.playerId===id);
  if(route)return t>=route.endsAt?'Beyond route landmark':'Run assigned route';
  if(f&&t>=f.contact&&f.result==='tackle')return 'Finish and slow';
  return model.jobs[id]?.title??'Check missing assignment';
}

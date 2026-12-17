import type {PlayDocV4} from '../../../football-core';
import {teachingLibrary} from '../../../football-core/library';
import {installCheck,isPaused,resolveStaffPlay} from '../../../football-core/installCheck';
import {jurisdictionForPlay} from '../../../football-core/jurisdiction';
import type {StaffRulebook} from '../../../football-core/staffRulebook';
import {setDefense} from '../../../football-core/playEditsV4';
import {resolveLivePlay} from '../../../football-core/livePlay';
import type {Rehearsal} from '../../../football-core/zoneRehearsal';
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

// A variant is disposable. Do not drop an intentional pressure, late rotation,
// manual alignment or coach read in order to get a runnable alternative.
export function scenarios(base:PlayDocV4,staff?:StaffRulebook) {
  const ctx={jurisdiction:jurisdictionForPlay(base),staff};
  if(isPaused(installCheck(base,ctx),'3d'))return [];
  const d=base.defense;
  if(!d||d.frontId!=='43-over'||d.rotation||d.pressureIds?.length||base.hot||!d.coverageId)return [];
  const standard=setDefense(base,d.coverageId).defense!;
  if(!d.defenders.every(a=>standard.defenders.some(b=>b.id===a.id&&a.role===b.role&&
    Math.hypot(a.at.x-b.at.x,a.at.y-b.at.y)<1e-6)))return [];
  return visibleCoverages.flatMap(c=>{
    if(c.id===d.coverageId)return [];
    // Changing the front/coverage clears stored releases. Resolve each look independently.
    const changed=setDefense(base,c.id);
    if(isPaused(installCheck(changed,ctx),'3d'))return [];
    const play=resolveStaffPlay(changed,staff);
    const model=resolveLivePlay(play);
    return model.finish?[{id:c.id,play,model}]:[];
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
  return {phase:give&&t>=give.t?'Secured':mesh&&t>=mesh.t?'Exchange':'Possession',holder} as const;
}

export function rolePhase(model:Rehearsal,motion:TeachingMotion,t:number,id:string,defending:boolean){
  const f=model.finish;
  if(t<0)return 'Check alignment';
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

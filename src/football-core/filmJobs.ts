// Teaching cues for the current synthetic rehearsal. Roles come from this
// drawing, matchup and finish, never from a clip's presumed play call.
import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import type { Rehearsal } from './zoneRehearsal';
import { zoneDrift, zoneLandmark, zoneLock } from './filmZone';

export type FilmJob = {
  id:string;
  side:'offense'|'defense';
  label:string;
  job:string;
  key:string;
  first:string;
  trigger:string;
  next:string;
  finish:string;
  replacement?:string;
};
type Action = Pick<FilmJob,'job'|'key'|'first'|'trigger'|'next'|'replacement'>;
const review:Action={
  job:'Coach Choice Needed',key:'Current drawing',first:'Confirm your assignment with the coach.',
  trigger:'When the assignment is set',next:'Rehearse the call before teaching it.',
};

/** Offense and defense have separate ID spaces. Always retain side and ID
 * together, even if a coach gives two positions the same name. */
export function allFilmJobs(play:PlayDocV4, model:Rehearsal):FilmJob[] {
  const defenders=play.defense?.defenders??[];
  const defender=(id?:string)=>defenders.find(d=>d.id===id)?.role;
  const receiver=(id?:string)=>play.players.find(p=>p.id===id)?.role;
  const perimeter=model.perimeter?.blockTargets;
  const finish=model.finish;
  const lines=(role:string)=>play.players.filter(p=>model.jobs[p.id]?.target===role);
  const climb=(role:string)=>play.players.find(p=>model.jobs[p.id]?.secondTarget===role);
  const shell=play.defense?.rotation??play.defense?.coverageId;
  function offense(p:PlayPlayerV4):Action {
    const a=model.jobs[p.id];
    if(!a)return review;
    const start={job:a.title,first:a.detail};
    if(p.role==='QB'){
      if(model.zone)return {...start,key:'RB at the mesh',trigger:'The back reaches the mesh',
        next:'Complete the called handoff. Carry out the empty-handed finish.'};
      return {...start,key:defender(finish?.keyId)??'Throwing window',trigger:'At the set point',
        next:finish?.reason??model.pass?.heldReason??'Hold the ball and confirm the progression.'};
    }
    if(model.zone&&p.role==='RB')return {...start,key:zoneLandmark(play),trigger:'Secure the give',
      next:zoneLock(play)?'Read WILL before cutting. He is free behind the locked edge.':'Read the leverage of the blocks before the cut.'};
    const route=model.routes.find(track=>track.playerId===p.id);
    if(route)return {...start,key:'Route landmark',trigger:'At the break',
      next:finish?.targetId===p.id?'Track the pass through the catch point.':'Finish the route and hold your spacing.'};
    const wide=defender(perimeter?.get(p.id));
    if(wide)return {...start,key:wide,trigger:'When '+wide+' closes',next:'Stay between '+wide+' and the runner.'};
    if(model.zone&&a.target){
      const partner=lines(a.target).find(other=>other.id!==p.id);
      const release=partner&&model.jobs[partner.id].secondTarget;
      return {...start,key:a.target,trigger:'Once '+a.target+' is secured',
        next:a.secondTarget?'Climb to '+a.secondTarget+'.':release?'Stay on '+a.target+' as '+partner!.role+' takes '+release+'.':
          'Keep the defender away from the run track.',
        ...(partner&&{replacement:a.replacementRoleId??partner.role})};
    }
    return {...start,key:a.target??a.title,trigger:'When pressure declares',
      next:a.target?'Stay between '+a.target+' and the QB.':'Scan for the next threat to the pocket.'};
  }

  function passFit(d:DefenderV4):Action {
    const fit=model.pass?.fits[d.id];
    if(!fit)return review;
    const key=fit.key?.role;
    const trigger='When the QB releases';
    const next='Break toward the catch point.';
    switch(fit.task){
      case 'rush':return {
        job:play.defense?.pressureIds?.includes(d.id)?'Called pressure':'Rush the passer',
        key:key??'QB',first:key?'Attack the set of '+key+'.':'Close on the QB through the free lane.',
        trigger,next:'Redirect from the rush toward the ball.',
      };
      case 'man':return {job:'Match '+key,key:key!,first:'Carry the release of '+key+' with a cushion.',
        trigger:'When '+key+' breaks',next:'Stay in phase through the break.'};
      case 'wall':return {job:'Wall the slant',key:key!,first:'Drive toward the inside break of '+key+'.',
        trigger:'When the route crosses inside',next:'Close the throwing window before breaking to the ball.'};
      case 'middle':return {job:'Deep middle',key:'QB and seams',first:'Gain depth over the middle.',trigger,next};
      case 'deep':return {job:shell==='cover-2'?'Deep half':shell==='cover-4'?'Deep quarter':'Outside third',
        key:key??'Deep release',first:key?'Stay over '+key+' and protect the deep lane.':'Gain depth over the release.',trigger,next};
      case 'low':return {job:'Low help',key:'Weak inside lane',first:'Work inside under the weak routes.',trigger,next};
      case 'flat':return {job:'Flat defender',key:'Outside release',first:'Widen under the outside route.',
        trigger:'When the ball leaves the pocket',next:'Drive to the throw without giving up outside leverage.'};
      case 'hook':return {job:'Inside hook',key:'Inside release',first:'Gain depth inside the flat defender.',
        trigger:'When the inside route enters your zone',next:'Squeeze the window and break on the throw.'};
    }
  }

  function runFit(d:DefenderV4):Action {
    const line=lines(d.role);
    const incoming=climb(d.role);
    const trigger='When the back declares';
    const next='Close toward the runner.';
    if(incoming)return {job:'Fit against the climb',key:incoming.role,
      first:'Shuffle toward the exchange.',trigger:'When '+incoming.role+' releases',
      next:'Square up to '+incoming.role+' and work back to the ball.'};
    if(line.length){
      const hold=line.find(p=>!model.jobs[p.id].secondTarget);
      const moving=line.find(p=>model.jobs[p.id].secondTarget);
      const overtake=hold&&moving&&zoneDrift(play,d)*(hold.at.x-moving.at.x)>0;
      return {job:line.length===2?'Take on the double team':'Fight the block',
        key:line.map(p=>p.role).join(' + '),
        first:overtake?(d.role==='DT-S'?'Widen toward the playside guard.':'Slant toward the ball.'):'Brace against the block.',
        trigger:moving?'When '+moving.role+' releases':trigger,
        next:moving&&hold?'Stay square against '+hold.role+' and find the ball.':next};
    }
    if(d.role==='MIKE'||d.role==='WILL')return {job:'Free run fit',key:'RB',first:'Shuffle toward the mesh.',trigger,next};
    if(!model.perimeter)return review;
    const blocker=receiver([...model.perimeter.blockTargets].find(([,id])=>id===d.id)?.[0]);
    switch(d.role){
      case 'DE-W':return {job:'Backside pursuit',key:'Mesh',first:'Close down the backside edge.',trigger,next};
      case 'CB-W':
      case 'CB-S':return {job:'Perimeter support',key:blocker??'Outside receiver',
        first:'Read the release and close the cushion.',trigger,next:'Fold inside toward the run.'};
      case 'SAM':return {job:'Outside fit',key:blocker??'Slot',first:'Step downhill toward the slot block.',trigger,next};
      case 'SS':return {job:'Alley support',key:'RB',first:'Read the give from your starting depth.',trigger,next};
      case 'FS':return {job:'Deep pursuit',key:blocker??'RB',first:'Track the back from depth.',trigger,
        next:'Close across the formation toward the cut.'};
      default:return review;
    }
  }

  function outcome(side:FilmJob['side'],id:string){
    if(!finish)return model.pass?.heldReason??'Stop at the teaching landmark and review the assignment.';
    if(side==='defense'){
      if(finish.tacklerId===id)return 'Stop the runner at contact.';
      if(finish.assist?.defenderId===id)return 'Arrive in support of the first defender.';
      return finish.result==='incomplete'?'Close on the throw until the ball falls incomplete.':'Pursue to the whistle.';
    }
    if(finish.targetId===id){
      if(finish.result==='incomplete')return 'The pass falls incomplete.';
      if(finish.result==='out')return 'The run ends at the sideline.';
      if(finish.result==='touchdown')return 'Carry the ball across the goal line.';
      return 'Secure the ball through contact with '+(defender(finish.tacklerId)??'the defender')+'.';
    }
    if(finish.qbId===id)return finish.kind==='run'?'Watch the back finish the run.':'Follow the throw through the finish.';
    return 'Stay with the play through the whistle.';
  }
  return [
    ...play.players.map(p=>({id:p.id,side:'offense' as const,label:p.role,...offense(p),finish:outcome('offense',p.id)})),
    ...defenders.map(d=>({id:d.id,side:'defense' as const,label:d.role,
      ...model.pass?passFit(d):model.zone?runFit(d):review,finish:outcome('defense',d.id)})),
  ];
}

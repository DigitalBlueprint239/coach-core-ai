import type { ReadStep } from '../../../../football-core/finishTypes';
import type { PlayDocV4 } from '../../../../football-core/playDocumentV4';
import type { Yards } from '../../../../football-core/types';
import type { Rehearsal } from '../../../../football-core/zoneRehearsal';
import { bearing, ease, turn } from '../../../../football-core/throwFlight';

export function checks(model?:Rehearsal) {
  const steps=model?.finish?.readSteps ?? model?.pass?.readSteps;
  return steps?.length ? steps : undefined;
}

// Keep each check visible on either side of its checkpoint. No receiver
// selected by the coach is changed as the quarterback moves his eyes.
export function checkIndex(steps:readonly ReadStep[],time:number) {
  const i=steps.findIndex((step,j)=>j>0&&time<(steps[j-1].at+step.at)/2);
  return i<0 ? steps.length-1 : i-1;
}

export function readPrompt(play:PlayDocV4,model:Rehearsal,time:number) {
  const steps=checks(model);
  if (!steps || time<.3 || (model.finish && time>=model.finish.release)) return;
  const i=checkIndex(steps,time);
  const step=steps[i];
  const role=play.players.find(p=>p.id===step.playerId)?.role;
  const key=play.defense?.defenders.find(d=>d.id===(step.keyId??step.watchId))?.role;
  if (!role) return;
  const checked=time>=step.at;
  const result=!checked?'':step.open?' · Lane clear':i+1<steps.length?' · Move on':' · No throw';
  const label='Read '+(i+1)+' · '+role+(key?' vs '+key:'')+result;
  return {key,label,detail:checked?step.reason:'Check '+role+(key?' against '+key:'')+'.'};
}

// Reconstruct the same world-space gaze for a stationary seek or a live
// rep. Track the current route and its nearby help, never the outcome of
// a later check. Player and defender IDs belong to separate namespaces.
export function scanYaw(steps:readonly ReadStep[],time:number,eye:Yards,chest:number,
  offense:Record<string,Yards>,defense:Record<string,Yards>) {
  const facing=(step:ReadStep)=>{
    const player=offense[step.playerId],key=step.keyId&&defense[step.keyId];
    if(!player)return chest;
    const route=bearing(eye,player);
    return key ? turn(route,bearing(eye,key),.32) : route;
  };
  let yaw=facing(steps[0]);
  for(let i=1;i<steps.length;i++) {
    const from=steps[i-1].at,to=steps[i].at;
    if(time<=from)break;
    yaw=turn(yaw,facing(steps[i]),ease(time,from,to));
    if(time<to)break;
  }
  const delta=yaw-chest;
  const neck=Math.atan2(Math.sin(delta),Math.cos(delta));
  return chest+Math.max(-1.08,Math.min(1.08,neck))*ease(time,.27,.52);
}

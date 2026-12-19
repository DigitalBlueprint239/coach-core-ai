import type {PlayDocV4} from './playDocumentV4';
import {setDefense} from './playEditsV4';
import {isLiveFront} from './content/fronts';
import {defensiveCallIssue,fireRoles,isCall,rotation,startingShell,supportsCall} from './callRules';
export * from './callRules';

// Explicit coach action only. Clear side-specific choices for the old opponent.
// A confirmed custom progression is always rechecked against a changed defense.
export function setDefensiveCall(play:PlayDocV4,id:string):PlayDocV4{
  const d=play.defense;
  if(!d?.coverageId||!isLiveFront(d.frontId))return play;
  if(id==='base'&&!d.packageId)return play;
  if(id!=='base'&&(!isCall(id)||!supportsCall(play,id)))return play;
  if(id===d.packageId&&!defensiveCallIssue(play))return play;
  const shell=isCall(id)?startingShell(play,id):d.coverageId;
  const clean={...d};
  delete clean.packageId;delete clean.rotation;delete clean.pressureIds;
  const next:PlayDocV4={...play,defense:clean,read:play.read.some(r=>r.focus.startsWith('Target '))?[]:play.read};
  delete next.hot;delete next.releases;delete next.installPolicy;delete next.reaction;
  if(next.staffOverrides&&Object.keys(next.staffOverrides.choices).some(k=>k.startsWith('inside-zone-')))delete next.staffOverrides;
  if(next.coachingCues){
    next.coachingCues=next.coachingCues.filter(c=>c.side==='offense');
    if(!next.coachingCues.length)delete next.coachingCues;
  }
  const result=setDefense(next,shell);
  if(!isCall(id))return result;
  const defense={...result.defense!,packageId:id};
  const rotate=rotation(id);
  if(rotate)defense.rotation=rotate;
  const roles=fireRoles(id);
  if(roles.length){
    const ids:string[]=[];
    for(const role of roles){
      const blitzer=defense.defenders.find(p=>p.role===role);
      if(!blitzer)return play;
      ids.push(blitzer.id);
    }
    defense.pressureIds=ids;
  }
  const applied={...result,defense};
  return roles.length===2?setDefense(applied,shell):applied;
}

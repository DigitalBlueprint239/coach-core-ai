import {inspectPlayV4} from '../../football-core/checksV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import type {PlayDocV4} from '../../football-core/playDocumentV4';
import {readInstall} from '../playbook2/v4/useInstall';
import {plays} from './catalog';
import {checkLocal, readDraft, type DraftRef} from './coachDraftStore';
import type {Day} from './practice';
import {objectives} from './practiceGoals';

// One practice call per exact revision. No catalog ID or additional mirror:
// both the hash and the handedness are already in the authored geometry.
export type InstalledDraft = {
  ref:DraftRef;
  play:PlayDocV4;
  projected:PlayDocV4;
  staffVersion:number;
};
const identity=/^saved:(draft-[a-f0-9]{32}):([1-9]\d{0,8})$/;
export const draftCallId=(ref:DraftRef)=>'saved:'+ref.id+':'+ref.revision;
export const isDraftCall=(id:string)=>typeof id==='string'&&identity.test(id);
export function validPinnedDraft(id:string,value:unknown):value is InstalledDraft {
  if(!isDraftCall(id)||!value||typeof value!=='object')return false;
  const pin=value as InstalledDraft;
  try{
    return Object.keys(pin).every(k=>['ref','play','projected','staffVersion'].includes(k))
      &&Object.keys(pin.ref).length===2&&typeof pin.ref.id==='string'
      &&Number.isSafeInteger(pin.ref.revision)&&draftCallId(pin.ref)===id
      &&Number.isSafeInteger(pin.staffVersion)&&pin.staffVersion>0
      &&checkLocal(pin.play).revision===pin.ref.revision
      &&checkLocal(pin.projected).revision===pin.ref.revision
      &&pin.play.name===pin.projected.name&&pin.play.ruleProfileId===pin.projected.ruleProfileId;
  }catch{return false;}
}

export function installedDraft(day:Day,id:string):InstalledDraft|undefined{
  return isDraftCall(id)&&day.installed.includes(id)?day.staff.calls[id]?.saved:undefined;
}
export function installedName(day:Day,id:string):string{
  const match=typeof id==='string'&&id.match(identity);
  if(!match)return plays.find(p=>p.id===id)?.name??id;
  const pin=installedDraft(day,id);
  const name=pin?.play.name??readDraft(match[1],Number(match[2]))?.name??'Saved play unavailable';
  return name+' · Rev '+match[2];
}

// A completed decision to hold the ball is a staff exercise. A broken
// assignment, missing progression or blocked 3D gate must still stop it.
export function staffHold(play:PlayDocV4){
  try{
    const book=readInstall(play);
    if(book.damaged||book.paused('3d'))return false;
    const review=inspectPlayV4(book.projected);
    if(review.qb.kind!=='coach'||review.findings.some(f=>f.severity==='error'||f.code==='assignment.missing'))return false;
    const rep=resolveLivePlay(book.projected);
    return !!(rep.pass?.staffNoThrow&&rep.pass.readSteps?.length&&rep.liveMotion&&
      Object.keys(rep.jobs).length===11&&rep.events.some(e=>e.label==='Whistle'));
  }catch{return false;}
}

function issue(book:ReturnType<typeof readInstall>):string|undefined{
  if(book.damaged)return 'Restore the Staff Rulebook before installing this play.';
  if(book.paused('3d'))return book.check.findings.find(f=>f.pauses.includes('3d'))?.message??'Check the staff choices before installing.';
  const review=inspectPlayV4(book.projected);
  const error=review.findings.find(f=>f.severity==='error'||(!review.zone&&f.code==='assignment.missing'));
  if(error)return error.message;
  if(review.qb.kind==='review')return 'Confirm the QB read for these routes first.';
  const model=resolveLivePlay(book.projected);
  if(model.pass?.heldReason)return model.pass.heldReason;
  if(!model.finish||Object.keys(model.jobs).length!==11)
    return 'This drawing needs a complete 3D rep before it can be installed.';
}
export function draftInstallIssue(play:PlayDocV4):string|undefined{
  try{return issue(readInstall(play));}
  catch{return 'Review the drawing and staff calls before installing.';}
}

export function installDraft(day:Day,ref:DraftRef,plan={goal:objectives[0],target:3}):Day {
  const id=draftCallId(ref);
  if(!isDraftCall(id)||!objectives.includes(plan.goal)||![2,3,4,5,6].includes(plan.target))
    throw Error('Check the saved play and practice goal.');
  if(day.installed.includes(id))return day;
  const play=readDraft(ref.id,ref.revision);
  if(!play)throw Error('This revision is missing. Reopen My plays and choose a saved version.');
  const book=readInstall(play);
  const problem=issue(book);
  if(problem)throw Error(problem);
  const saved={ref:{id:ref.id,revision:ref.revision},play,projected:book.projected,staffVersion:book.staff.version};
  if(!validPinnedDraft(id,saved))throw Error('Check the saved revision and effective staff choices.');
  const call={goal:plan.goal,target:plan.target,mirror:false,saved};
  return {...day,installed:[...day.installed,id],staff:{...day.staff,calls:{...day.staff.calls,[id]:call}}};
}

type Resolution={play?:PlayDocV4;reason?:string;newer?:number};
export function resolveInstalledDraft(day:Day,id:string):Resolution {
  const pin=installedDraft(day,id);
  const missing='Saved version unavailable. Open My plays and check this revision before continuing.';
  if(!pin||!validPinnedDraft(id,pin))return {reason:missing};
  // Rehydrate through the draft store to preserve the WeakMap identity used
  // by rehearsal and lesson approval. An older revision never follows head.
  const play=readDraft(pin.ref.id,pin.ref.revision);
  const latest=readDraft(pin.ref.id);
  if(!play||!latest||JSON.stringify(play)!==JSON.stringify(pin.play))return {reason:missing};
  const newer=latest.revision>pin.ref.revision?latest.revision:undefined;
  try{
    const book=readInstall(play);
    if(book.damaged||JSON.stringify(book.projected)!==JSON.stringify(pin.projected)){
      return {newer,reason:'Staff calls changed. Review My plays and save a new version to use the new assignments.'};
    }
    const reason=issue(book);
    return reason?{reason,newer}:{play,newer};
  }catch{return {reason:missing};}
}

import {gapCalls, gapFormation, gapKind, type GapKind} from './gapIdentity';
import {gapAlignmentProblem, gapAssignments, gapJobs} from './gapPlays';
import {gapMotion} from './gapMotion';
import {customRunKind} from './customRunIdentity';
import {validatePlayDocV4, type AssignmentV4, type PlayDocV4} from './playDocumentV4';
import type {Rehearsal} from './zoneRehearsal';
import {setDefense} from './playEditsV4';

export {isCustomRun, customRunKind} from './customRunIdentity';

type Choices = {switchClimb:boolean; hip:boolean};
type Jobs = Rehearsal['jobs'];
const owner=(play:PlayDocV4,role:string)=>play.players.find(p=>p.role===role)?.id;

function double(play:PlayDocV4,kind:GapKind){
  const right=play.formation.strength==='right';
  return kind==='iso'
    ?{first:right?'LG':'RG',alternate:'C',lineman:'NT'}
    :{first:right?'RT':'LT',alternate:right?'RG':'LG',lineman:'DT-S'};
}
export function customRunChoices(play:PlayDocV4){
  const kind=customRunKind(play);
  if(!kind)return;
  const roles=double(play,kind);
  const alternate=owner(play,roles.alternate);
  const switchClimb=play.assignments.some(a=>a.playerId===alternate&&a.kind==='block'&&a.rule==='combo');
  const hip=play.assignments.some(a=>a.kind==='run-track'&&a.playerId===owner(play,'RB')&&
    a.track.aimingPoint===(kind==='iso'?'guard-outside-hip':'tackle-outside-hip'));
  return {kind,switchClimb,hip,...roles,climb:switchClimb?roles.alternate:roles.first,
    stay:switchClimb?roles.first:roles.alternate,puller:play.formation.strength==='right'?'LG':'RG'};
}

// In this version the "combo" blocker is the one who comes off the double.
// The "down" or "base" partner stays. Both rule fields must agree. Changing
// only one assignment must never silently select a different climber.
function jobsFor(play:PlayDocV4,kind:GapKind,settings:Choices):AssignmentV4[]{
  const {first,alternate}=double(play,kind);
  const climb=owner(play,settings.switchClimb?alternate:first);
  const stay=owner(play,settings.switchClimb?first:alternate);
  return gapAssignments(play,kind).map((a):AssignmentV4=>{
    if(a.kind==='block'){
      if(a.playerId===climb)return {...a,rule:'combo'};
      if(a.playerId===stay)return {...a,rule:kind==='iso'?'base':'down'};
    }
    if(a.kind==='run-track'&&settings.hip)
      return {...a,track:{...a.track,aimingPoint:kind==='iso'?'guard-outside-hip':'tackle-outside-hip'}};
    return a;
  });
}

// Explicit editor action, never called while loading or simulating a play.
// Keep the stable player IDs, hash, teaching notes, wide splits and movement.
// Switching the blocking family moves the fullback to its stated starting side.
export function designCustomRun(play:PlayDocV4,kind:GapKind):PlayDocV4{
  const original=customRunKind(play)??gapKind(play);
  if(!original||!Object.hasOwn(gapCalls,kind)||play.formation.personnel!=='21'||
    play.players.length!==11||gapFormation(kind).players.some(mark=>!owner(play,mark.role)))return play;
  const mirrored=play.formation.strength==='left';
  const next:PlayDocV4={...play,concept:{id:'staff-gap-'+kind+'@1',family:'run'}};
  if(original!==kind){
    const form=gapFormation(kind);
    next.formation={...play.formation,sourceId:form.id,name:mirrored&&kind==='power'?'I Left':form.name};
    next.players=play.players.map(p=>p.role!=='FB'?p:{...p,at:{x:(mirrored?-1:1)*gapCalls[kind].offset+0,y:p.at.y}});
    if(play.name===gapCalls[original].name)next.name=gapCalls[kind].name;
  }
  const settings=customRunChoices(play)??{switchClimb:false,hip:false};
  next.assignments=[...jobsFor(next,kind,settings),...play.assignments.filter(a=>a.kind==='motion')];
  if(original!==kind&&play.defense?.coverageId&&!gapAlignmentProblem(play,original))
    return setDefense(next,play.defense.coverageId);
  return next;
}

// A change to a landmark cannot silently repair an unrelated edited block.
export function editCustomRun(play:PlayDocV4,change:Partial<Choices>):PlayDocV4{
  const settings=customRunChoices(play);
  if(!settings||gapFormation(settings.kind).players.some(mark=>!owner(play,mark.role)))return play;
  const jobs=jobsFor(play,settings.kind,{...settings,...change});
  const pair=[owner(play,settings.first),owner(play,settings.alternate)];
  const assignments=play.assignments.map(a=>{
    if((a.kind==='block'&&change.switchClimb!==undefined&&pair.includes(a.playerId))||
       (a.kind==='run-track'&&change.hip!==undefined&&a.playerId===owner(play,'RB')))
      return jobs.find(j=>j.playerId===a.playerId)??a;
    return a;
  });
  return {...play,assignments};
}

export function customRunProblem(play:PlayDocV4):string|undefined {
  const invalid=validatePlayDocV4(play)[0];
  if(invalid)return invalid;
  const kind=customRunKind(play);
  if(!kind)return 'Choose a 21-personnel staff run.';
  const problem=gapAlignmentProblem(play,kind);
  if(problem)return problem;
  const settings=customRunChoices(play)!;
  const assigned=play.assignments.filter(a=>a.kind!=='motion');
  if(assigned.length!==11)return 'Give each of the 11 players a job. Restore the blocking call or undo the edit.';
  for(const expected of jobsFor(play,kind,settings)){
    const a=assigned.find(j=>j.playerId===expected.playerId);
    if(a?.kind==='block'&&expected.kind==='block'&&a.rule===expected.rule)continue;
    if(a?.kind==='run-track'&&expected.kind==='run-track'&&a.track.aimingPoint===expected.track.aimingPoint&&
       a.track.side===expected.track.side&&a.track.read===expected.track.read)continue;
    if(a?.kind==='read'&&expected.kind==='read'&&a.key===expected.key&&a.rule===expected.rule)continue;
    const role=play.players.find(q=>q.id===expected.playerId)!.role;
    return 'Check '+role+' for '+gapCalls[kind].name+'. Restore the blocking call or undo that job edit.';
  }
}

export function customRunJobs(play:PlayDocV4):Jobs{
  const {kind,climb,stay,lineman,hip}=customRunChoices(play)!;
  const jobs=gapJobs(play,kind);
  jobs[owner(play,climb)!]={title:'Double '+lineman+' to WILL',target:lineman,secondTarget:'WILL',
    detail:'Help '+stay+' secure '+lineman+'. Climb to WILL after '+stay+' takes over.'};
  jobs[owner(play,stay)!]={title:'Secure '+lineman,target:lineman,
    detail:'Work with '+climb+' on '+lineman+'. Stay on '+lineman+' when '+climb+' leaves for WILL.'};
  if(hip){
    const back=jobs[owner(play,'RB')!];
    const landmark=(kind==='iso'?'Guard':'Tackle')+' outside hip';
    back.title=landmark+' · '+play.formation.strength;
    back.detail+=' Hug the outside hip of the '+(kind==='iso'?'guard':'tackle')+' on entry.';
  }
  return jobs;
}

export function customRunRehearsal(play:PlayDocV4):Rehearsal{
  const issue=customRunProblem(play);
  if(issue)return {duration:0,jobs:{},warnings:[issue],routes:[],zone:false,events:[],paths:{},
    sample:()=>({positions:Object.fromEntries(play.players.map(p=>[p.id,p.at])),headings:{}})};
  const settings=customRunChoices(play)!;
  return gapMotion(play,settings.kind,customRunJobs(play),settings);
}

import {staffDrawing} from '../../football-core/staffDrawing';
import { fiveStudyNames, isFiveStudy } from '../../football-core/fiveStudy';
import {gapKind,gapCalls} from '../../football-core/gapIdentity';
import {motionStart} from '../../football-core/preSnapPath';
import {responseCue,preSnapLesson} from '../playbook2/v4/preSnapCue';
import {roleCue} from '../../football-core/playDocumentV4';
import {validatePlayDocV4,type PlayDocV4} from '../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../football-core/livePlay';

import {teachingMotion} from '../../football-core/teachingMotion';
import {ENGINE,teachingModel,type Pause} from '../playbook2/v4/executionStudy';
import {cameraNames} from '../playbook2/v4/studio';
import {draftRef,readDraft,type DraftRef} from './coachDraftStore';
import {stations,students,type Role} from './practice';

import {allFilmJobs} from '../../football-core/filmJobs';
import {teachingCheckHeld,teachingHoldsRole,teachingPolicyFor} from '../../football-core/teachingPolicy';
import {kindFor,rulesByKind} from '../../football-core/filmInstall';
import {installedRead} from '../../football-core/passInstall';
import {inspectPlayV4} from '../../football-core/checksV4';
import {isLiveFront} from '../../football-core/defense';
import {STATUS_BADGE} from '../../football-core/verification';
import {drawingKey} from '../../football-core/quarterback';
import {RULE_NODES} from '../../football-core/ruleNode';
import {readInstall} from '../playbook2/v4/useInstall';
import {defensiveLook} from '../playbook2/v4/defensiveLook';

const KEY='coach-core.demo.practice-moments.1';
export { KEY as MOMENTS_KEY };
export type LessonAction={kind:'help'}|{kind:'answer';answer:string};
export type LessonReview={job:boolean;key:boolean};
type LessonResponse={
  binding:string;answer?:string;help?:true;review?:LessonReview;walkthrough?:true;
};
export type Moment={
  response?:LessonResponse;
  original?:PlayDocV4; lessonVersion?:number; archived?:boolean;
  play:PlayDocV4; source?:DraftRef; pause:Pause; engine:string; staffVersion?:number;
  event:string; job:string; position:string; period:number; recipient:number;
  objective:string; question:string; observation:string; approved:boolean; approvalRef?:string;
};
export function group(position:string):'OL'|'QB'|'WR'|'RB'|'DB'|'DL'|'LB'{
  if(/^(DE-[SW]|DT-[SW]|NG-[SW]|NT)$/.test(position))return 'DL';
  if(/^(MIKE|WILL|SAM|JACK)$/.test(position))return 'LB';
  if(/^(CB-[SW]|FS|SS|NICKEL)$/.test(position))return 'DB';
  if(position==='FB')return 'RB';
  return /^(C|LG|LT|RG|RT)$/.test(position)?'OL':position==='QB'||position==='RB'?position:'WR';
}
export const eligible=(role:string)=>students.filter(p=>p[2]===group(role));
function positionFor(play:PlayDocV4,pause:Pause){
  // Offense and defense can legally reuse an ID. Preserve the offensive
  // selection for the camera, but bind a defensive pin only to its own unit.
  const focus=play.players.find(p=>p.id===pause.selected);
  if(!focus)return;
  return pause.defenderId===undefined?focus.role:play.defense?.defenders.find(d=>d.id===pause.defenderId)?.role;
}
function teachingCues(play:PlayDocV4,position:string){
  const policy=play.installPolicy;
  if(!policy||play.defense?.frontId!=='43-over')return [];
  return rulesByKind[policy.kind].flatMap(rule=>{
    const option=policy.install_options[rule.key];
    if(!rule.roles.includes(position)||!option?.selected)return [];
    return [option.custom_cue_en,option.custom_cue_es].filter(Boolean);
  });
}
// A five-receiver lesson from the single-window engine needs a coach
// review before replay. Other installations retain their existing pins.
const lessonEngine=(p:PlayDocV4)=>isFiveStudy(p)?ENGINE+'-five-scan-v1':ENGINE;

function shownReads(play:PlayDocV4,model:ReturnType<typeof resolveLivePlay>,time:number){
  const steps=model.finish?.readSteps?.filter(s=>s.at<=time);
  if(!steps?.length)return;
  return 'On this rep · '+steps.map((s,i)=>{
    const role=play.players.find(p=>p.id===s.playerId)!.role;
    const watch=play.defense?.defenders.find(d=>d.id===s.watchId)?.role;
    return s.at.toFixed(2)+' s · '+role+' · '+(s.open?'Clear lane on read '+(i+1)+'.'+(watch?' Check '+watch+'.':''):s.reason);
  }).join(' ');
}
export function prepare(play:PlayDocV4,pause:Pause,selected:number,source=draftRef(play)):Moment{
  if(staffDrawing(play))throw Error('Custom drawings are for staff rehearsal only.');
  const model=pause.teaching?teachingModel(play):resolveLivePlay(play);
  const position=positionFor(play,pause);
  const defender=pause.defenderId!==undefined;
  const task=defender?allFilmJobs(play,model).find(j=>j.side==='defense'&&j.id===pause.defenderId):undefined;
  const job=defender?undefined:model.jobs[pause.selected];
  if(!position||(!job&&!task)||task?.job==='Coach Choice Needed'||!Number.isFinite(pause.time)||pause.time<motionStart(play)||
    pause.time>model.duration+.0001||(!pause.teaching&&!model.finish&&!model.pass?.heldReason))
    throw Error('Check the assignment and time.');
  const wording=roleCue(play,defender?'defense':'offense',pause.defenderId??pause.selected);
  const movement=defender?responseCue(play,pause.defenderId):preSnapLesson(play,pause.selected);
  const cues=[...teachingCues(play,position),wording?.en,wording?.es];
  const assignment=task ? [task.job,'Key '+task.key,task.first,task.trigger+', '+task.next,task.finish] :
    [job!.title,job!.detail!==job!.title&&job!.detail];
  const mark=model.events.filter(e=>e.t<=pause.time).at(-1);
  const assist=model.finish?.assist;
  const event=assist&&pause.time>=assist.arrived&&mark?.label==='Contact'?'Support':mark?.label??'Pre-snap';
  const roster=eligible(position);
  const fiveRead=position==='QB'&&event==='Read'&&!!fiveStudyNames(play);
  // Pin the rulebook behind this exact snapshot, just as we pin the play revision.
  return {play,source,pause,position,event,engine:lessonEngine(play),staffVersion:readInstall(play).staff.version,period:3,
    recipient:(roster.find(p=>p[0]===selected)??roster[0])[0],
    job:[movement,...assignment,...cues,position==='QB'&&shownReads(play,model,pause.time)].filter(Boolean).join(' · '),
    objective:fiveRead?'Name the first two receivers and check the throwing window.':defender?'Name your key and explain what makes you react as '+position+'.':
      movement?'Explain the pre-snap movement and your job at the snap.':
      'Walk through the '+position+' assignment and name the first landmark.',
    question:fiveRead?'Who is first in your coach’s order, and who is next if that window closes?':movement?'What happens before the snap, and what is your job as '+position+'?':
      'At this pause, what is your job as '+position+'?',observation:'',approved:false};
}
// A saved projection can contain inherited choices. It is evidence of what was
// taught, never the input to a new install. Keep the original for catalog pins.
export function pinLesson(play:PlayDocV4,pause:Pause,recipient:number){
  const source=draftRef(play);
  const install=readInstall(play);
  if(install.paused('3d'))throw Error('Finish the Staff Rulebook choices before adding a moment.');
  const m=prepare(install.projected,pause,recipient,source);
  return source?m:{...m,original:play};
}
function authored(m:Moment,latest=false){
  return m.source?readDraft(m.source.id,latest?undefined:m.source.revision):m.original;
}
function wordingContext(m:Moment){
  // A coach can refer to teammates, route depth, leverage or protection in
  // the question. Compare the whole projected call, including its direction
  // and read order. Ignore administrative edits. The job includes this
  // player's own cues, so another player's private note can change safely.
  const play={...m.play,revision:1,name:'',tags:[],notes:'',coachingCues:undefined};
  return dependencies(play,m.position);
}
export function refreshLesson(m:Moment):Moment{
  const play=authored(m,true);
  if(!play)throw Error('Open the original play in Playbook and select a new moment.');
  if(positionFor(play,m.pause)!==m.position)throw Error('This position changed. Select the player again in Playbook.');
  const next=pinLesson(play,m.pause,m.recipient);
  if(next.event!==m.event)throw Error('This pause moved. Select a new moment in Playbook.');
  // Keep the earlier wording on its original moment. A changed call starts
  // with this position's neutral draft for the coach to review and approve.
  if(next.job!==m.job||wordingContext(next)!==wordingContext(m))return {...next,period:m.period};
  return {...next,period:m.period,objective:m.objective,question:m.question};
}

// Same drawing, assignments and relevant choices. Ignore a change to a
// different family's policy or another position's private instruction.
function dependencies(play:PlayDocV4,position:string){
  const {installPolicy:policy,...drawing}=play;
  // Even an indirect change to the throw can affect a defender's finish.
  // Compare every movement option, but only this role's teaching cues.
  const choices=policy&&rulesByKind[policy.kind].map(r=>{
    const option=policy.install_options[r.key];
    return [r.key,option.selected,...(r.roles.includes(position)?[option.custom_cue_en,option.custom_cue_es]:[])];
  });
  return JSON.stringify([drawing,choices]);
}
function currentInstall(m:Moment){
  const raw=authored(m);
  // Older catalog pins can't distinguish inherited calls from explicit
  // exceptions. A matching staff version cannot prove the source.
  if(!raw)return;
  const install=readInstall(raw);
  if(install.damaged||m.staffVersion===undefined||m.staffVersion>install.staff.version||
    dependencies(install.projected,m.position)!==dependencies(m.play,m.position))return;
  return {raw,install};
}
// Earlier saved QB drafts used this exact neutral cue even after confirmation.
// Keep the old text for staff review. Only an explicit refresh creates a new key.
function priorOrderDraft(m:Moment,expected?:Moment){
  const prior='Confirm the read for the current routes.';
  if(m.position!=='QB'||!m.source||m.play.install||m.pause.defenderId!==undefined||
    m.approved||m.archived||m.lessonVersion!==undefined||m.approvalRef!==undefined||
    m.response!==undefined||!m.job.includes(prior))return false;
  const {qb}=inspectPlayV4(m.play);
  if(qb.kind!=='coach')return false;
  const current=expected??prepare(m.play,m.pause,m.recipient,m.source);
  const cue='Coach order · '+qb.lines.join(' → ');
  return current.job.includes(cue)&&current.job.replace(cue,prior)===m.job;
}
export function canReplay(m:Moment){
  if(m.engine!==lessonEngine(m.play)||priorOrderDraft(m))return false;
  const review=readInstall(m.play);
  return !review.paused('3d')&&JSON.stringify(review.projected)===JSON.stringify(m.play);
}
export function statusOf(m:Moment){
  if(m.archived)return 'Archived lesson. A newer approval replaced this assignment.';
  if(m.engine!==lessonEngine(m.play))return 'The rehearsal engine changed. Review this moment again.';
  if(priorOrderDraft(m))return 'Review needed. Refresh from the saved play to check the confirmed QB order before sharing.';
  const current=m.source&&readDraft(m.source.id);
  if(m.source&&!current)return 'Source unavailable. Open the original in Playbook before sharing.';
  if(!m.source&&!m.original)return 'Review needed. Staff v'+(m.staffVersion??'?')+' has no original drawing. Open the play again in Playbook.';
  if(!currentInstall(m))
    return 'Review needed. This moment uses Staff v'+(m.staffVersion??'?')+'. Check the current calls before sharing.';
  if(current&&current.revision!==m.source?.revision)return 'Review needed. Your play is now at revision '+current.revision+'. This lesson stays on revision '+m.play.revision+'.';
  return '';
}
type LessonReference={nodeId:string;badge:string;coachAnswer?:string};
// A saved coach progression is a local answer key, never a catalog rule.
// Derive the answer from the checked revision so existing pinned drafts stay readable.
function coachProgression(m:Moment,play:PlayDocV4,live:ReturnType<typeof resolveLivePlay>):LessonReference|undefined{
  if(!m.source||m.source.revision!==play.revision||
    play.install||play.installPolicy||(play.defense?.rotation&&!play.defense.packageId)||!live.pass||
    live.finish?.kind!=='pass'||live.pass.staffNoThrow)return;
  const {qb,findings,protection}=inspectPlayV4(play);
  const five = fiveStudyNames(play);
  if(isFiveStudy(play) && (!five || qb.orderedIds.length!==5 || qb.orderedIds.some(id=>!five.has(id))))return;
  if(qb.kind!=='coach'||!protection?.valid||protection.freeIds.length||
    !qb.orderedIds.length||live.finish.primaryId!==qb.orderedIds[0]||!qb.orderedIds.includes(live.finish.targetId)||
    findings.some(f=>f.severity==='error'||f.code==='assignment.missing')||
    play.players.some(p=>!live.jobs[p.id]?.title)||play.assignments.some(a=>a.kind==='route'&&!a.template&&!five?.has(a.playerId)))return;
  if(m.pause.defenderId!==undefined){
    // A default-front custom pass may teach the named motion responders
    // when their exact alignment and live fit have both been resolved.
    // The coach's offensive progression is never a defensive answer key.
    const d=play.defense,defender=m.pause.defenderId;
    if(!d||(d.frontId==='43-over'&&!d.packageId&&!responseCue(play,defender))||!isLiveFront(d.frontId)||!live.pass.fits[defender]||
      d.defenders.find(p=>p.id===defender)?.role!==m.position||
      !Object.hasOwn(RULE_NODES,'defensive-fit@1'))return;
    // A later save cannot authorize an old draft. Keep an already approved
    // snapshot pinned until the coach replaces or withdraws it.
    if(!m.approved&&readDraft(m.source.id)?.revision!==play.revision)return;
    try{
      const actual=prepare(play,m.pause,m.recipient,m.source);
      if(actual.position!==m.position||actual.recipient!==m.recipient||
        actual.event!==m.event||actual.job!==m.job)return;
    }catch{return;}
    return {nodeId:'defensive-fit@1',badge:STATUS_BADGE.draft};
  }
  const id=m.pause.selected;
  const receiver=qb.options.find(o=>o.id===id);
  const rank=qb.orderedIds.indexOf(id);
  let answer=m.job;
  if(m.position==='QB'){
    const wording=roleCue(play,'offense',id);
    answer=[preSnapLesson(play,id),live.jobs[id].title,'Read '+qb.lines.map((line,i)=>(i+1)+'. '+line).join(' → '),
      'Confirm the coverage and throwing window after the snap.',!m.pause.teaching&&shownReads(play,live,m.pause.time),wording?.en,wording?.es].filter(Boolean).join(' · ');
  }else if(receiver){
    const alignment=receiver.side==='middle'?'in the middle':'on the '+receiver.side;
    answer+=(preSnapLesson(play,id)?' · At the snap, align ':' · Align ')+alignment+'. '+(rank>=0?'QB read '+(rank+1)+'.':'Outside the QB’s selected progression.');
  }else if(!protection.jobs[id])return;
  return {nodeId:'coach-progression',badge:STATUS_BADGE.draft,coachAnswer:answer};
}
export function lessonReference(m:Moment):LessonReference|undefined{
  if(staffDrawing(m.play)||m.play.concept?.id==='counter-gt@1')return;
  if(m.archived||m.engine!==lessonEngine(m.play)||positionFor(m.play,m.pause)!==m.position||priorOrderDraft(m))return;
  const current=currentInstall(m);
  if(!current)return;
  const {install,raw}=current;
  const {check,staff,badge,projected}=install;
  // Film policy is authored against the original front. Alternate looks use
  // their own deterministic role checks and may never inherit that answer.
  const kind=projected.defense?.frontId==='43-over'?kindFor(projected):undefined;
  if(kind){
    const policy=teachingPolicyFor(raw,staff,kind);
    if(teachingHoldsRole(policy,m.position)||teachingCheckHeld(policy,check))return;
  }else if(check.weakest==='rejected'||install.paused('player-check'))return;
  const zone=projected.concept?.id==='inside-zone@1'&&projected.concept.family==='run';
  if(!zone&&((projected.defense?.pressureIds?.length&&!projected.defense.packageId)||projected.hot))return;
  const live=resolveLivePlay(projected);
  if(live.pass?.heldReason||!live.finish)return;
  if(!zone&&projected.read.some(step=>step.focus.startsWith('Target '))){
    if(install.paused('3d')||install.paused('player-check'))return;
    return coachProgression(m,projected,live);
  }
  const gap=gapKind(projected);
  if(gap){
    if(live.finish.kind!=='run'||install.paused('3d')||install.paused('player-check'))return;
    const id=m.pause.defenderId!==undefined?'defensive-fit@1':gapCalls[gap].id;
    return Object.hasOwn(RULE_NODES,id)?{nodeId:id,badge}:undefined;
  }
  if(!zone&&!installedRead(projected))return;
  const nodeId=m.pause.defenderId!==undefined?'defensive-fit@1':
    zone?(group(m.position)==='OL'?'inside-zone-blocking@1':'inside-zone-give@1'):
      projected.install!.id+'@'+projected.install!.version;
  return Object.hasOwn(RULE_NODES,nodeId)?{nodeId,badge}:undefined;
}
export function ready(m:Moment){
  return !!(m.objective.trim()&&m.question.trim()&&m.job.trim()&&stations[m.period]&&
    eligible(m.position).some(p=>p[0]===m.recipient));
}
// Local demo binding, not an authentication credential. A changed recipient,
// defensive look, rulebook, play, pause or publicly shown cue needs a new review.
function approvalRef(m:Moment){
  return JSON.stringify([m.engine,m.play.teamId,m.play.name,m.source?.id,m.play.revision,m.staffVersion,
    m.play.formation.strength,drawingKey(m.play),m.play.installPolicy,m.play.coachingCues,m.pause.selected,m.pause.defenderId,m.position,
    m.pause.time,m.pause.teaching,m.recipient,m.period,m.event,m.objective,m.question,m.job,
    ...(m.original||m.lessonVersion!==undefined?[m.original,m.lessonVersion]:[]),
    ...(m.source&&m.play.read.some(step=>step.focus.startsWith('Target '))?[m.play.read]:[])]);
}
export function approve(m:Moment,role:Role):Moment{
  if(role!=='Coach'||!ready(m)||statusOf(m)||!lessonReference(m))return m;
  const actual=prepare(m.play,m.pause,m.recipient,m.source);
  if(actual.job!==m.job||actual.event!==m.event)return m;
  return {...m,response:undefined,approved:true,approvalRef:approvalRef(m)};
}
function released(m:Moment,player:number){
  return !m.archived&&m.approved&&m.recipient===player&&ready(m)&&m.approvalRef===approvalRef(m);
}
const summaries={
  DL:'Watch how the defensive line works around a blocker and then finds the ball.',
  LB:'Watch how the linebacker reads the first movement and closes space with teammates.',
  DB:'Watch how the defensive back protects space and reacts when the ball moves.',
  QB:'Watch how the quarterback handles the snap and follows the call.',
  RB:'Watch the running back’s first steps and how they help the team.',
  WR:'Watch how the receiver creates space and stays involved away from the ball.',
  OL:'Watch how the linemen work together to protect the play.',
};
export const familySummary=(m:Moment)=>summaries[group(m.position)];
export function familyCard(m:Moment,role:Role,player:number){
  if(role!=='Parent'||!released(m,player)||!lessonReference(m))return;
  return {title:m.play.name,revision:m.play.revision,position:m.position,summary:familySummary(m)};
}
function validAnswer(text:unknown):text is string{
  return typeof text==='string'&&text.length<=240&&!!text.trim();
}
function validReview(review:LessonReview){
  return !!review&&typeof review.job==='boolean'&&typeof review.key==='boolean';
}
// A response is meaningful only for its exact approval, including the recipient,
// play and delivery versions, unit, role, pause and wording. Never copy it forward.
export function responseFor(m:Moment){
  const r=m.response;
  if(!r||!m.approvalRef||r.binding!==m.approvalRef||!m.approved||m.archived||
    (!r.help&&!r.answer)||(r.answer!==undefined&&!validAnswer(r.answer))||
    (r.help!==undefined&&r.help!==true)||(r.walkthrough!==undefined&&(r.walkthrough!==true||!r.help))||
    (r.review!==undefined&&(!r.answer||!validReview(r.review))))return;
  return {answer:r.answer,help:r.help,walkthrough:r.walkthrough,
    review:r.review&&{job:r.review.job,key:r.review.key}};
}
export function recordLessonAction(rows:Moment[],m:Moment,role:Role,player:number,action:LessonAction){
  if(!rows.includes(m)||role!=='Player'||!released(m,player)||!lessonReference(m))return rows;
  const previous=responseFor(m);
  if(action.kind==='answer'){
    if(previous?.answer||!validAnswer(action.answer))return rows;
  }else if(action.kind!=='help'||previous?.help)return rows;
  const response:LessonResponse={binding:m.approvalRef!,...previous,...(action.kind==='answer'?
    {answer:action.answer.trim()}:{help:true})};
  return rows.map(item=>item===m?{...m,response}:item);
}
export function evaluateLesson(m:Moment,role:Role,choice:LessonReview|'walkthrough'){
  const prev=responseFor(m);
  if(role!=='Coach'||!prev||!released(m,m.recipient)||!lessonReference(m))return m;
  if(choice==='walkthrough'){
    if(!prev.help||prev.walkthrough)return m;
    return {...m,response:{...m.response!,walkthrough:true as const}};
  }
  if(!prev.answer||prev.review||!validReview(choice))return m;
  return {...m,response:{...m.response!,review:{job:choice.job,key:choice.key}}};
}
// Freeze the same sampled frame the coach pinned. Only anonymous coordinates,
// unit and selected role go to the learner, without routes or future positions.
function lessonStill({play,pause}:Moment){
  const model=pause.teaching?teachingModel(play):resolveLivePlay(play);
  const frame=model.sample(pause.time);
  const motion=teachingMotion(play,model,pause.time,true);
  const players=[
    ...play.players.map(p=>({at:frame.positions[p.id],defense:false,
      selected:pause.defenderId===undefined&&p.id===pause.selected})),
    ...(play.defense?.defenders??[]).map(p=>({at:motion.defense[p.id]??p.at,defense:true,selected:p.id===pause.defenderId})),
  ].map(({at,defense,selected})=>({x:at.x,y:at.y,defense,selected}));
  const ball=motion.football??frame.ball;
  return {players,ball:ball&&{x:ball.x,y:ball.y}};
}
// Only approved fields cross the demo role boundary. Never hand the player the
// whole play, staff notes, another athlete's name or a mutable revision handle.
export function card(m:Moment,role:Role,player:number){
  if(role!=='Player'||!released(m,player))return;
  const ref=lessonReference(m);
  if(!ref)return;
  return {nodeId:ref.nodeId,badge:ref.badge,title:m.play.name,version:m.lessonVersion??1,revision:m.play.revision,position:m.position,time:m.pause.time,
    event:m.event,example:ref.coachAnswer?'Coach-selected order':m.pause.teaching?'Assignment example':'Rule-based example',
    look:defensiveLook(m.play),job:ref.coachAnswer??m.job,objective:m.objective,question:m.question,still:lessonStill(m),response:responseFor(m)};
}
// Drawing versions and delivery versions advance independently. Only a
// coach's named approval changes the active set. Keep separate pause times.
function assignment(m:Moment,byPosition=false){
  const play=m.play;
  const id=m.source?.id??[play.concept?.id,play.name,play.formation.strength,play.ball.hash,play.defense?.frontId,play.defense?.coverageId,...(play.defense?.packageId?[play.defense.packageId]:[])];
  const defense=m.pause.defenderId!==undefined;
  const swapsSides=m.source&&!defense&&/^(LG|RG|LT|RT)$/.test(m.position);
  const focus=swapsSides
    ? byPosition?['position',m.position]:['player',m.pause.selected]
    : [m.position,m.pause.defenderId??m.pause.selected];
  return JSON.stringify([play.teamId,play.ruleProfileId,id,m.recipient,defense?'defense':'offense',focus]);
}
export function releasePlan(rows:Moment[],m:Moment){
  // A flip keeps the diagram ID but swaps guard and tackle labels. The same
  // athlete can be taught the mirrored blocker or the new occupant of LG.
  // Both supersede that athlete's prior LG lesson on explicit replacement.
  const player=assignment(m),position=assignment(m,true);
  const same=rows.filter(row=>assignment(row)===player||
    (player!==position&&row.play.revision!==m.play.revision&&assignment(row,true)===position));
  const version=1+Math.max(0,...same.map(row=>row.lessonVersion??(row.approved?1:0)));
  const replace=same.filter(row=>row!==m&&row.approved&&!row.archived&&
    (row.play.revision!==m.play.revision||Math.abs(row.pause.time-m.pause.time)<.001));
  return {version,replace};
}
export function releaseLesson(rows:Moment[],m:Moment,role:Role,replace:boolean){
  if(!rows.includes(m)||m.approved||m.archived)return rows;
  const plan=releasePlan(rows,m);
  if(plan.replace.length&&!replace)return rows;
  const next=approve({...m,lessonVersion:plan.version},role);
  if(!next.approved)return rows;
  return rows.map(row=>row===m?next:plan.replace.includes(row)?
    {...row,archived:true,approved:false,approvalRef:undefined}:row);
}
export function familyLessons(rows:Moment[],role:Role,player:number){
  const groups=new Map<string,NonNullable<ReturnType<typeof familyCard>>&{pauses:number;version:number}>();
  for(const row of rows){
    const family=familyCard(row,role,player);
    if(!family)continue;
    const key=assignment(row);
    const prior=groups.get(key);
    if(prior&&prior.revision>family.revision)continue;
    const pauses=prior?.revision===family.revision?prior.pauses+1:1;
    const version=Math.max(row.lessonVersion??1,prior?.version??0);
    groups.set(key,{...family,pauses,version});
  }
  return [...groups.values()];
}
export function restoreMoments():Moment[]{
  return parseMoments(sessionStorage.getItem(KEY));
}
export function parseMoments(data:string|null):Moment[]{
  if(!data)return [];
  const rows=JSON.parse(data) as Moment[];
  if(!Array.isArray(rows)||rows.length>12)throw Error();
  for(const m of rows){
    if((m.archived!==undefined&&(typeof m.archived!=='boolean'||(m.archived&&m.approved)))||
      (m.lessonVersion!==undefined&&(!Number.isSafeInteger(m.lessonVersion)||m.lessonVersion<1))||
      (m.original!==undefined&&(m.source||validatePlayDocV4(m.original).length||m.original.teamId!=='local-example'||
        m.original.createdBy!==undefined||m.original.players.some(p=>p.rosterRef!==undefined)||
        m.original.ruleProfileId!==m.play.ruleProfileId||m.original.revision!==m.play.revision))||
      validatePlayDocV4(m.play).length||m.play.teamId!=='local-example'||m.play.createdBy||
      m.play.players.some(p=>p.rosterRef)||!Object.hasOwn(cameraNames,m.pause.camera)||
      (m.staffVersion!==undefined&&(!Number.isSafeInteger(m.staffVersion)||m.staffVersion<1))||
      typeof m.approved!=='boolean'||typeof m.engine!=='string'||!Number.isFinite(m.pause.time)||
      m.pause.time<motionStart(m.play)||m.pause.time>60||!Number.isInteger(m.period)||!stations[m.period]||
      typeof m.position!=='string'||positionFor(m.play,m.pause)!==m.position||
      (m.approvalRef!==undefined&&typeof m.approvalRef!=='string')||
      !eligible(m.position).some(p=>p[0]===m.recipient)||
      [m.pause.teaching,m.pause.three,m.pause.clean,m.pause.tactical,m.pause.hidden,m.pause.wide].some(v=>typeof v!=='boolean')||
      [m.event,m.job,m.question,m.objective,m.observation].some(v=>typeof v!=='string')||
      (m.source&&(!/^draft-[a-f0-9]{32}$/.test(m.source.id)||m.source.revision!==m.play.revision)))throw Error();
    if(m.engine===lessonEngine(m.play)){
      const expected=prepare(m.play,m.pause,m.recipient,m.source);
      if(expected.event!==m.event||(expected.job!==m.job&&!priorOrderDraft(m,expected)))throw Error();
    }
    if(m.approved&&((!m.original&&!m.source)||m.approvalRef!==approvalRef(m)))m.approved=false;
    if(m.response!==undefined&&!m.archived&&!responseFor(m))delete m.response;
  }
  return rows;
}
export function saveMoments(rows:Moment[]){
  if(!rows.length)sessionStorage.removeItem(KEY);
  else sessionStorage.setItem(KEY,JSON.stringify(rows));
}

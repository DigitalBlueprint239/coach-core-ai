import {roleCue} from '../../football-core/playDocumentV4';
import {validatePlayDocV4,type PlayDocV4} from '../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {resolveRehearsal} from '../../football-core/zoneRehearsal';
import {ENGINE,type Pause} from '../playbook2/v4/executionStudy';
import {cameraNames} from '../playbook2/v4/studio';
import {draftRef,readDraft,type DraftRef} from './coachDraftStore';
import {stations,students,type Role} from './practice';

import {allFilmJobs} from '../../football-core/filmJobs';
import {policyHolds,rulesByKind} from '../../football-core/filmInstall';
import {installedRead} from '../../football-core/passInstall';
import {drawingKey} from '../../football-core/quarterback';
import {RULE_NODES} from '../../football-core/ruleNode';
import {readInstall} from '../playbook2/v4/useInstall';

const KEY='coach-core.demo.practice-moments.1';
export type Moment={
  play:PlayDocV4; source?:DraftRef; pause:Pause; engine:string; staffVersion?:number;
  event:string; job:string; position:string; period:number; recipient:number;
  objective:string; question:string; observation:string; approved:boolean; approvalRef?:string;
};
export function group(position:string):'OL'|'QB'|'WR'|'RB'|'DB'|'DL'|'LB'{
  if(/^(DE-[SW]|DT-S|NT)$/.test(position))return 'DL';
  if(/^(MIKE|WILL|SAM)$/.test(position))return 'LB';
  if(/^(CB-[SW]|FS|SS)$/.test(position))return 'DB';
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
  if(!policy)return [];
  return rulesByKind[policy.kind].flatMap(rule=>{
    const option=policy.install_options[rule.key];
    if(!rule.roles.includes(position)||!option?.selected)return [];
    return [option.custom_cue_en,option.custom_cue_es].filter(Boolean);
  });
}
export function prepare(play:PlayDocV4,pause:Pause,selected:number,source=draftRef(play)):Moment{
  const model=pause.teaching?resolveRehearsal(play):resolveLivePlay(play);
  const position=positionFor(play,pause);
  const defender=pause.defenderId!==undefined;
  const task=defender?allFilmJobs(play,model).find(j=>j.side==='defense'&&j.id===pause.defenderId):undefined;
  const job=defender?undefined:model.jobs[pause.selected];
  if(!position||(!job&&!task)||task?.job==='Coach Choice Needed'||!Number.isFinite(pause.time)||pause.time< -1||
    pause.time>model.duration+.0001||(!pause.teaching&&!model.finish&&!model.pass?.heldReason))
    throw Error('Check the assignment and time.');
  const wording=roleCue(play,defender?'defense':'offense',pause.defenderId??pause.selected);
  const cues=[...teachingCues(play,position),wording?.en,wording?.es];
  const assignment=task ? [task.job,'Key '+task.key,task.first,task.trigger+', '+task.next,task.finish] :
    [job!.title,job!.detail!==job!.title&&job!.detail];
  const mark=model.events.filter(e=>e.t<=pause.time).at(-1);
  const assist=model.finish?.assist;
  const event=assist&&pause.time>=assist.arrived&&mark?.label==='Contact'?'Support':mark?.label??'Pre-snap';
  const roster=eligible(position);
  // Pin the rulebook behind this exact snapshot, just as we pin the play revision.
  return {play,source,pause,position,event,engine:ENGINE,staffVersion:readInstall(play).staff.version,period:3,
    recipient:(roster.find(p=>p[0]===selected)??roster[0])[0],
    job:[...assignment,...cues].filter(Boolean).join(' · '),
    objective:defender?'Name your key and explain what makes you react as '+position+'.':
      'Walk through the '+position+' assignment and name the first landmark.',
    question:'At this pause, what is your job as '+position+'?',observation:'',approved:false};
}
export function statusOf(m:Moment){
  if(m.engine!==ENGINE)return 'The rehearsal engine changed. Review this moment again.';
  if(m.staffVersion!==undefined&&m.staffVersion!==readInstall(m.play).staff.version)
    return 'Review needed. This moment uses Staff v'+m.staffVersion+'. Pin a new moment to use the current calls.';
  if(!m.source)return '';
  const current=readDraft(m.source.id);
  if(!current)return 'Source unavailable. The saved moment stays pinned.';
  if(current.revision!==m.source.revision)return 'Review needed. Your play is now at revision '+current.revision+'. This lesson stays on revision '+m.play.revision+'.';
  return '';
}
export function lessonReference(m:Moment){
  if(m.engine!==ENGINE||positionFor(m.play,m.pause)!==m.position)return;
  const {check,staff,badge,projected}=readInstall(m.play);
  if(check.weakest==='rejected'||(m.staffVersion!==undefined&&m.staffVersion!==staff.version))return;
  const holds=projected.installPolicy?policyHolds(projected.installPolicy):[];
  if(holds.some(h=>h.rule.roles.includes(m.position)))return;
  // Only an unrelated film choice can be ignored here. Existing install,
  // legality, protection and stale read findings apply to the whole check.
  if(check.findings.some(f=>f.pauses.includes('player-check')&&
    !(f.gate==='G-variation-undecided'&&holds.some(h=>h.rule.key===f.ruleLocator))))return;
  const zone=projected.concept?.id==='inside-zone@1'&&projected.concept.family==='run';
  if(!zone&&(!installedRead(projected)||projected.defense?.pressureIds?.length||projected.hot))return;
  const live=resolveLivePlay(projected);
  if(live.pass?.heldReason||!live.finish)return;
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
    m.pause.time,m.pause.teaching,m.recipient,m.period,m.event,m.objective,m.question,m.job]);
}
export function approve(m:Moment,role:Role):Moment{
  if(role!=='Coach'||!ready(m)||statusOf(m)||!lessonReference(m))return m;
  const actual=prepare(m.play,m.pause,m.recipient,m.source);
  if(actual.job!==m.job||actual.event!==m.event)return m;
  return {...m,approved:true,approvalRef:approvalRef(m)};
}
function released(m:Moment,player:number){
  return m.approved&&m.recipient===player&&ready(m)&&m.approvalRef===approvalRef(m);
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
// Only approved fields cross the demo role boundary. Never hand the player the
// whole play, staff notes, another athlete's name or a mutable revision handle.
export function card(m:Moment,role:Role,player:number){
  if(role!=='Player'||!released(m,player))return;
  const ref=lessonReference(m);
  if(!ref)return;
  return {...ref,title:m.play.name,revision:m.play.revision,position:m.position,time:m.pause.time,
    event:m.event,example:m.pause.teaching?'Assignment example':'Rule-based example',
    job:m.job,objective:m.objective,question:m.question};
}
export function restoreMoments():Moment[]{
  const data=sessionStorage.getItem(KEY);
  if(!data)return [];
  const rows=JSON.parse(data) as Moment[];
  if(!Array.isArray(rows)||rows.length>12)throw Error();
  for(const m of rows){
    if(validatePlayDocV4(m.play).length||m.play.teamId!=='local-example'||m.play.createdBy||
      m.play.players.some(p=>p.rosterRef)||!Object.hasOwn(cameraNames,m.pause.camera)||
      (m.staffVersion!==undefined&&(!Number.isSafeInteger(m.staffVersion)||m.staffVersion<1))||
      typeof m.approved!=='boolean'||typeof m.engine!=='string'||!Number.isFinite(m.pause.time)||
      m.pause.time< -1||m.pause.time>60||!Number.isInteger(m.period)||!stations[m.period]||
      typeof m.position!=='string'||positionFor(m.play,m.pause)!==m.position||
      (m.approvalRef!==undefined&&typeof m.approvalRef!=='string')||
      !eligible(m.position).some(p=>p[0]===m.recipient)||
      [m.pause.teaching,m.pause.three,m.pause.clean,m.pause.tactical,m.pause.hidden,m.pause.wide].some(v=>typeof v!=='boolean')||
      [m.event,m.job,m.question,m.objective,m.observation].some(v=>typeof v!=='string')||
      (m.source&&(!/^draft-[a-f0-9]{32}$/.test(m.source.id)||m.source.revision!==m.play.revision)))throw Error();
    if(m.approved&&m.approvalRef!==approvalRef(m))m.approved=false;
    if(m.engine===ENGINE){
      const expected=prepare(m.play,m.pause,m.recipient,m.source);
      if(expected.job!==m.job||expected.event!==m.event)throw Error();
    }
  }
  return rows;
}
export function saveMoments(rows:Moment[]){
  if(!rows.length)sessionStorage.removeItem(KEY);
  else sessionStorage.setItem(KEY,JSON.stringify(rows));
}

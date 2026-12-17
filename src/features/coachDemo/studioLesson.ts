import {validatePlayDocV4,type PlayDocV4} from '../../football-core/playDocumentV4';
import {resolveLivePlay} from '../../football-core/livePlay';
import {resolveRehearsal} from '../../football-core/zoneRehearsal';
import {ENGINE,type Pause} from '../playbook2/v4/executionStudy';
import {cameraNames} from '../playbook2/v4/studio';
import {draftRef,readDraft,type DraftRef} from './coachDraftStore';
import {stations,students,type Role} from './practice';

import {installedBlockingNodeId,installedQuestionNodeId} from '../../football-core/installCheck';
import {readInstall} from '../playbook2/v4/useInstall';

const KEY='coach-core.demo.practice-moments.1';
export type Moment={
  play:PlayDocV4; source?:DraftRef; pause:Pause; engine:string; staffVersion?:number;
  event:string; job:string; position:string; period:number; recipient:number;
  objective:string; question:string; observation:string; approved:boolean;
};
export function group(position:string){
  return /^(C|LG|LT|RG|RT)$/.test(position)?'OL':/^(QB|RB)$/.test(position)?position:'WR';
}
export const eligible=(role:string)=>students.filter(p=>p[2]===group(role));
export function prepare(play:PlayDocV4,pause:Pause,selected:number,source=draftRef(play)):Moment{
  const model=pause.teaching?resolveRehearsal(play):resolveLivePlay(play);
  const position=play.players.find(p=>p.id===pause.selected)?.role;
  const job=model.jobs[pause.selected];
  if(!position||!job||!Number.isFinite(pause.time)||pause.time< -1||pause.time>model.duration+.0001||
    (!pause.teaching&&!model.finish))throw Error('Check the assignment and time.');
  const mark=model.events.filter(e=>e.t<=pause.time).at(-1);
  const assist=model.finish?.assist;
  const event=assist&&pause.time>=assist.arrived&&mark?.label==='Contact'?'Support':mark?.label??'Pre-snap';
  const roster=eligible(position);
  // Pin the rulebook behind this exact snapshot, just as we pin the play revision.
  return {play,source,pause,position,event,engine:ENGINE,staffVersion:readInstall(play).staff.version,period:3,
    recipient:(roster.find(p=>p[0]===selected)??roster[0])[0],
    job:[job.title,job.detail!==job.title&&job.detail].filter(Boolean).join(' · '),
    objective:'Walk through the '+position+' assignment and name the first landmark.',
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
  const {paused,staff,badge}=readInstall(m.play);
  if(m.engine!==ENGINE||paused('player-check'))return;
  const nodeId=(group(m.position)==='OL'&&installedBlockingNodeId(m.play,staff))||installedQuestionNodeId(m.play,staff);
  return nodeId?{nodeId,badge}:undefined;
}
export function ready(m:Moment){
  return !!(m.objective.trim()&&m.question.trim()&&m.job.trim()&&stations[m.period]&&
    eligible(m.position).some(p=>p[0]===m.recipient));
}
export function approve(m:Moment,role:Role):Moment{
  return role==='Coach'&&ready(m)&&!statusOf(m)&&lessonReference(m)?{...m,approved:true}:m;
}
// Only approved fields cross the demo role boundary. Never hand the player the
// whole play, staff notes, another athlete's name or a mutable revision handle.
export function card(m:Moment,role:Role,player:number){
  if(role!=='Player'||!m.approved||m.recipient!==player||!ready(m))return;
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
      !m.play.players.some(p=>p.id===m.pause.selected&&p.role===m.position)||
      !eligible(m.position).some(p=>p[0]===m.recipient)||
      [m.pause.teaching,m.pause.three,m.pause.clean,m.pause.tactical,m.pause.hidden,m.pause.wide].some(v=>typeof v!=='boolean')||
      [m.event,m.job,m.question,m.objective,m.observation].some(v=>typeof v!=='string')||
      (m.source&&(!/^draft-[a-f0-9]{32}$/.test(m.source.id)||m.source.revision!==m.play.revision)))throw Error();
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
